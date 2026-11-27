import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import * as Sentry from '@sentry/nestjs';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { CAPTURED_PAYMENT_STATUSES, PaymentStatus } from '../domain/payment-status.enum';
import { Order } from '../../order/domain/order.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { PaymentRefundService, RefundAccountInput } from './payment-refund.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentAlertService } from './payment-alert.service';
import { RefundPaymentDto } from '../dto/refund-payment.dto';

// 고객은 배송 준비 전(결제대기/결제완료)까지만 직접 취소할 수 있습니다.
export const CANCELABLE_BY_CUSTOMER: OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PAID,
];
// 관리자는 발송 전까지 취소할 수 있습니다(발송 후는 환불로 처리).
export const CANCELABLE_BY_ADMIN: OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PAID,
  OrderStatus.PREPARING,
];
const SHIPPED_STATUSES: OrderStatus[] = [OrderStatus.SHIPPED, OrderStatus.DELIVERED];

// 환불 결과: NONE(돈이 안 들어온 주문) / DONE(환불 완료) / PENDING(결제사 확인 중 —
// 자동으로 마무리됨) / MANUAL(수동 무통장입금이라 관리자가 직접 이체 필요)
export type CancelRefundStatus = 'NONE' | 'DONE' | 'PENDING' | 'MANUAL';

export interface CancelResult {
  order: Order;
  refundStatus: CancelRefundStatus;
}

interface CancelContext {
  reason: string;
  reasonCategory: CancellationReasonCategory;
  actorEmail: string;
  allowedFrom: OrderStatus[];
  initiator: 'customer' | 'admin' | 'system';
  refundReceiveAccount?: RefundAccountInput;
  manualRefundAccount?: string;
}

// 주문 취소와 결제 취소/환불을 하나의 흐름으로 묶습니다. 예전에는 주문만 취소돼서 카드
// 결제가 취소되지 않고, 결제가 CONFIRMED로 남아 매출에도 계속 잡혔습니다.
//
// 순서: (돈이 들어온 경우) 환불 먼저 → 주문 취소. 환불이 거절되면 주문은 그대로 둬서
// 고객이 계좌를 고치는 등 다시 시도할 수 있습니다. (돈이 안 들어온 경우) 가상계좌 무효화
// → 주문 취소 + 결제 CANCELED를 한 트랜잭션으로.
@Injectable()
export class OrderCancellationService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly orderService: OrderService,
    private readonly refundService: PaymentRefundService,
    private readonly reconcileService: PaymentReconcileService,
    private readonly alertService: PaymentAlertService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async cancelForCustomer(
    userId: string,
    orderId: string,
    input: {
      reason: string;
      reasonCategory?: CancellationReasonCategory;
      refundAccount?: RefundAccountInput;
    },
  ): Promise<CancelResult> {
    const order = await this.orderService.findByIdForUser(userId, orderId);
    return this.cancel(order, {
      reason: input.reason,
      // 고객 본인이 취소하는 것 자체가 "고객 변심"의 의미이므로 기본값을 채웁니다.
      reasonCategory: input.reasonCategory ?? CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
      actorEmail: order.user?.email ?? 'customer',
      allowedFrom: CANCELABLE_BY_CUSTOMER,
      initiator: 'customer',
      refundReceiveAccount: input.refundAccount,
    });
  }

  async cancelForGuest(input: {
    orderNumber: string;
    recipientPhone: string;
    reason: string;
    reasonCategory?: CancellationReasonCategory;
    refundAccount?: RefundAccountInput;
  }): Promise<CancelResult> {
    const order = await this.orderService.findByOrderNumberForGuest({
      orderNumber: input.orderNumber,
      recipientPhone: input.recipientPhone,
    });
    return this.cancel(order, {
      reason: input.reason,
      reasonCategory: input.reasonCategory ?? CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
      actorEmail: 'guest',
      allowedFrom: CANCELABLE_BY_CUSTOMER,
      initiator: 'customer',
      refundReceiveAccount: input.refundAccount,
    });
  }

  async cancelForAdmin(
    orderId: string,
    input: {
      reason: string;
      reasonCategory: CancellationReasonCategory;
      refundReceiveAccount?: RefundAccountInput;
      refundAccount?: string;
    },
    adminEmail: string,
  ): Promise<CancelResult> {
    const order = await this.orderService.findByIdOrFail(orderId);
    return this.cancel(order, {
      reason: input.reason,
      reasonCategory: input.reasonCategory,
      actorEmail: adminEmail,
      allowedFrom: CANCELABLE_BY_ADMIN,
      initiator: 'admin',
      refundReceiveAccount: input.refundReceiveAccount,
      manualRefundAccount: input.refundAccount,
    });
  }

  // 결제 기한이 지난 결제대기 주문을 자동 취소합니다(대사 크론). 취소 직전에 토스에 실제
  // 상태를 물어, 그 사이 입금/승인된 주문은 취소하지 않고 결제완료로 반영합니다.
  async cancelOverdue(order: Order): Promise<CancelResult | null> {
    return this.cancel(order, {
      reason: '결제 기한 초과로 자동 취소',
      reasonCategory: CancellationReasonCategory.PAYMENT_TIMEOUT,
      actorEmail: 'system',
      allowedFrom: [OrderStatus.PENDING_PAYMENT],
      initiator: 'system',
    }).catch((error) => {
      if (error instanceof BadRequestException) {
        return null;
      }
      throw error;
    });
  }

  // 관리자 환불입니다. 발송 전 주문을 전액 환불하면 주문도 함께 취소(재고 복구)하고,
  // 발송 후 전액 환불이면 주문을 REFUNDED로 표시합니다. 부분 환불은 주문을 그대로 둡니다.
  async refundForAdmin(
    paymentId: string,
    dto: RefundPaymentDto,
    adminEmail: string,
  ): Promise<{ payment: Payment; refundStatus: CancelRefundStatus }> {
    const payment = await this.findPaymentOrFail(paymentId);
    if (!CAPTURED_PAYMENT_STATUSES.includes(payment.status)) {
      throw new BadRequestException('결제가 완료된 건만 환불할 수 있습니다.');
    }
    const remaining = Number(payment.amount) - Number(payment.refundedAmount);
    const isFullRefund = dto.amount === undefined || dto.amount === remaining;

    if (isFullRefund && CANCELABLE_BY_ADMIN.includes(payment.order.status)) {
      const result = await this.cancel(payment.order, {
        reason: dto.reason,
        reasonCategory: dto.reasonCategory,
        actorEmail: adminEmail,
        allowedFrom: CANCELABLE_BY_ADMIN,
        initiator: 'admin',
        refundReceiveAccount: dto.refundReceiveAccount,
        manualRefundAccount: dto.refundAccount,
      });
      return {
        payment: await this.findPaymentOrFail(paymentId),
        refundStatus: result.refundStatus,
      };
    }

    const refund = await this.refundService.refund(paymentId, {
      amount: dto.amount,
      reason: dto.reason,
      reasonCategory: dto.reasonCategory,
      actorEmail: adminEmail,
      refundReceiveAccount: dto.refundReceiveAccount,
      manualRefundAccount: dto.refundAccount,
    });
    if (
      refund.status === 'DONE' &&
      refund.payment.status === PaymentStatus.REFUNDED &&
      SHIPPED_STATUSES.includes(payment.order.status)
    ) {
      await this.orderService.markRefunded(payment.order.id, adminEmail, dto.reason);
    }
    return { payment: await this.findPaymentOrFail(paymentId), refundStatus: refund.status };
  }

  private async cancel(order: Order, context: CancelContext): Promise<CancelResult> {
    if (!context.allowedFrom.includes(order.status)) {
      throw new BadRequestException(
        order.status === OrderStatus.CANCELED
          ? '이미 취소된 주문입니다.'
          : '배송 준비가 시작된 주문은 직접 취소할 수 없습니다. 고객센터로 문의해주세요.',
      );
    }

    let payment = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });

    // 결제 대기 중이라도 결제사 쪽에서는 이미 승인/입금됐을 수 있습니다(웹훅 도착 전).
    // 최신 상태를 먼저 반영해야 "돈은 들어왔는데 환불 없이 취소"되는 일을 막습니다.
    if (payment && payment.status === PaymentStatus.PENDING && payment.providerPaymentKey) {
      payment = (await this.reconcileService.syncFromPg(payment)).payment;
    }

    if (payment && CAPTURED_PAYMENT_STATUSES.includes(payment.status)) {
      return this.cancelWithRefund(order, payment, context);
    }
    return this.cancelBeforePayment(order, payment, context);
  }

  private async cancelWithRefund(
    order: Order,
    payment: Payment,
    context: CancelContext,
  ): Promise<CancelResult> {
    if (context.initiator === 'system') {
      // 자동만료는 결제 전 주문만 대상입니다. 그 사이 결제가 확인됐으면 취소하지 않습니다.
      throw new BadRequestException('결제가 확인된 주문입니다.');
    }

    // 수동 무통장입금은 시스템이 돈을 돌려보낼 수 없습니다. 고객 취소는 주문만 취소하고
    // 관리자에게 환불 요청으로 넘깁니다. 관리자 취소는 직접 이체했다고 보고 기록합니다.
    if (payment.method === PaymentMethod.BANK_TRANSFER && context.initiator === 'customer') {
      const canceled = await this.orderService.cancelOrder(order.id, {
        reason: context.reason,
        reasonCategory: context.reasonCategory,
        changedByEmail: context.actorEmail,
        allowedFrom: context.allowedFrom,
        withinTransaction: async (manager) => {
          await manager.update(Payment, payment.id, {
            refundRequestedAt: new Date(),
            refundRequestReason: `주문 취소: ${context.reason}`,
            refundRequestReasonCategory: context.reasonCategory,
          });
        },
      });
      this.alertService.notifyAdmins(
        '무통장입금 주문 취소 — 수동 환불 필요',
        `주문 ${order.orderNumber}이 고객 요청으로 취소되었습니다. ${Number(payment.amount).toLocaleString()}원을 직접 이체한 뒤 관리자 화면에서 환불 처리해주세요.`,
      );
      return { order: canceled, refundStatus: 'MANUAL' };
    }

    if (payment.method === PaymentMethod.VIRTUAL_ACCOUNT && !context.refundReceiveAccount) {
      const hasRequestedAccount = Boolean(payment.refundRequestAccountNumber);
      if (!hasRequestedAccount) {
        throw new BadRequestException(
          '입금이 완료된 가상계좌 주문은 환불받을 계좌(은행·계좌번호·예금주)를 입력해주세요.',
        );
      }
    }

    // 돈을 돌려보내기 직전에 주문 상태를 다시 확인합니다(그 사이 발송 처리됐으면 환불하지 않음).
    const latest = await this.orderService.findByIdOrFail(order.id);
    if (!context.allowedFrom.includes(latest.status)) {
      throw new BadRequestException(
        '주문 상태가 바뀌어 취소할 수 없습니다. 새로고침 후 확인해주세요.',
      );
    }

    const refund = await this.refundService.refund(payment.id, {
      reason: context.reason,
      reasonCategory: context.reasonCategory,
      actorEmail: context.actorEmail,
      refundReceiveAccount: context.refundReceiveAccount,
      manualRefundAccount: context.manualRefundAccount,
    });

    if (refund.status === 'PENDING') {
      // 결제사 응답을 못 받아 환불 여부를 아직 모릅니다. 여기서 주문을 취소하면 환불이 결국
      // 실패했을 때 "주문은 취소·재고는 복구됐는데 돈은 받은" 상태가 됩니다. 그래서 주문은
      // 그대로 두고 결제 보류를 걸어 발송만 막습니다. 크론이 환불 완료를 확인하면
      // repairRefundedOrders가 주문을 취소하고, 실패로 결론 나면 관리자에게 알립니다.
      await this.orderService.holdPayment(order.id, '환불 결과 확인 중(취소 요청됨)');
      return { order: await this.orderService.findByIdOrFail(order.id), refundStatus: 'PENDING' };
    }

    try {
      const canceled = await this.orderService.cancelOrder(order.id, {
        reason: context.reason,
        reasonCategory: context.reasonCategory,
        changedByEmail: context.actorEmail,
        allowedFrom: context.allowedFrom,
      });
      return { order: canceled, refundStatus: refund.status };
    } catch (error) {
      // 환불은 됐는데 그 사이 주문 상태가 바뀌어(예: 관리자가 발송 처리) 취소하지 못한 경우입니다.
      Sentry.captureException(error);
      this.alertService.notifyAdmins(
        '환불 후 주문 취소 실패',
        `주문 ${order.orderNumber}의 결제는 환불되었지만 주문 상태를 취소로 바꾸지 못했습니다(${error instanceof Error ? error.message : String(error)}). 발송을 중단하거나 주문 상태를 확인해주세요.`,
      );
      throw new BadRequestException(
        '환불은 완료되었지만 주문 상태 변경에 실패했습니다. 고객센터에서 확인 후 처리해드릴게요.',
      );
    }
  }

  private async cancelBeforePayment(
    order: Order,
    payment: Payment | null,
    context: CancelContext,
  ): Promise<CancelResult> {
    if (payment && payment.status === PaymentStatus.PENDING) {
      // 발급된 가상계좌를 먼저 무효로 만들어, 취소 후 고객이 입금하지 못하게 합니다. 결과를
      // 모르면(타임아웃) 주문은 취소하고 크론이 무효 처리를 재시도합니다.
      await this.refundService.voidPendingPayment(payment, context.reason);
    }

    const canceled = await this.orderService.cancelOrder(order.id, {
      reason: context.reason,
      reasonCategory: context.reasonCategory,
      changedByEmail: context.actorEmail,
      allowedFrom: context.allowedFrom,
      withinTransaction: payment
        ? async (manager) => {
            await manager.update(
              Payment,
              { id: payment.id, status: PaymentStatus.PENDING },
              { status: PaymentStatus.CANCELED },
            );
          }
        : undefined,
    });

    await this.auditLogService.record('order.cancel', context.actorEmail, order.id, {
      reason: context.reason,
      reasonCategory: context.reasonCategory,
      paymentId: payment?.id ?? null,
    });
    return { order: canceled, refundStatus: 'NONE' };
  }

  // 전액 환불됐는데 주문이 아직 결제완료/준비중 등으로 남은 건을 정리합니다(대사 크론).
  // 환불 → 주문 취소 사이에 서버가 죽거나, 환불 결과를 늦게 확인한 경우 주문이 그대로 남아
  // 발송될 수 있어서입니다. 진행 중인 취소 흐름과 겹치지 않도록 환불 후 2분이 지난 건만 봅니다.
  async repairRefundedOrders(): Promise<number> {
    const payments = await this.paymentRepository.find({
      where: {
        status: PaymentStatus.REFUNDED,
        refundedAt: LessThan(new Date(Date.now() - 2 * 60 * 1000)),
        order: { status: In([...CANCELABLE_BY_ADMIN, ...SHIPPED_STATUSES]) },
      },
      take: 50,
    });
    let repaired = 0;
    for (const payment of payments) {
      try {
        if (CANCELABLE_BY_ADMIN.includes(payment.order.status)) {
          await this.orderService.cancelOrder(payment.order.id, {
            reason: '환불 완료 후 주문 상태 자동 정리',
            reasonCategory: payment.refundReasonCategory ?? CancellationReasonCategory.OTHER,
            changedByEmail: 'system',
            allowedFrom: CANCELABLE_BY_ADMIN,
          });
        } else {
          await this.orderService.markRefunded(
            payment.order.id,
            'system',
            '환불 완료 후 주문 상태 자동 정리',
          );
        }
        repaired += 1;
      } catch (error) {
        Sentry.captureException(error);
      }
    }
    if (repaired > 0) {
      this.alertService.notifyAdmins(
        '환불된 주문 상태 정리',
        `환불은 끝났지만 주문 상태가 남아 있던 ${repaired}건을 자동으로 취소/환불 처리했습니다. 해당 주문이 발송되지 않았는지 확인해주세요.`,
      );
    }
    return repaired;
  }

  private async findPaymentOrFail(paymentId: string): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
      relations: { cancellations: true },
    });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    return payment;
  }
}
