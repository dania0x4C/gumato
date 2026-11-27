import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, MoreThan, Not, Repository } from 'typeorm';
import * as Sentry from '@sentry/nestjs';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod, TOSS_PAYMENT_METHODS } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { bankName } from '../domain/bank-codes';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';
import { TossPayment } from '../infrastructure/toss/toss-payment.types';
import { PaymentStateService, PaymentSyncResult } from './payment-state.service';
import { PaymentRefundService } from './payment-refund.service';
import { PaymentAlertService } from './payment-alert.service';
import { OrderService } from '../../order/order.service';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { AuditLogService } from '../../audit-log/audit-log.service';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../../core/notification/notification.interface';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

const KST_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

// 토스 결제 상태를 우리 쪽에 반영(PaymentStateService)하고, 그 결과에 따른 후속 처리를
// 합니다: 고객 알림, 취소된 주문에 들어온 돈의 자동 환불, 관리자 알림. 승인·웹훅·대사
// 크론이 모두 이 서비스를 거칩니다.
@Injectable()
export class PaymentReconcileService {
  private readonly logger = new Logger(PaymentReconcileService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly tossClient: TossPaymentsClient,
    private readonly stateService: PaymentStateService,
    private readonly refundService: PaymentRefundService,
    private readonly alertService: PaymentAlertService,
    private readonly orderService: OrderService,
    private readonly auditLogService: AuditLogService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  // 토스에 현재 상태를 물어 반영합니다. paymentKey가 없으면(결제창을 열기만 한 경우)
  // 주문 ID로 조회하고, 토스에도 결제가 없으면 아무것도 하지 않습니다.
  async syncFromToss(payment: Payment): Promise<PaymentSyncResult> {
    if (!TOSS_PAYMENT_METHODS.includes(payment.method) || !payment.providerOrderId) {
      return { payment, outcome: 'NOOP' };
    }
    let toss: TossPayment;
    try {
      toss = payment.providerPaymentKey
        ? await this.tossClient.getPayment(payment.providerPaymentKey)
        : await this.tossClient.getPaymentByOrderId(payment.providerOrderId);
    } catch (error) {
      if (!payment.providerPaymentKey) {
        // 결제창만 열고 인증하지 않은 시도는 토스에 결제가 없습니다(NOT_FOUND_PAYMENT).
        return { payment, outcome: 'NOOP' };
      }
      throw error;
    }
    return this.applyAndHandle(payment.id, toss);
  }

  async applyAndHandle(paymentId: string, toss: TossPayment): Promise<PaymentSyncResult> {
    const result = await this.stateService.apply(paymentId, toss);
    await this.handleOutcome(result);
    return result;
  }

  private async handleOutcome({
    payment,
    outcome,
    virtualAccountRefundFailed,
    holdApplied,
  }: PaymentSyncResult): Promise<void> {
    const order = payment.order;
    if (virtualAccountRefundFailed) {
      this.alertService.notifyAdmins(
        '가상계좌 환불 입금 실패',
        `주문 ${order.orderNumber}의 환불금이 고객 계좌로 입금되지 못했습니다(${payment.providerRefundStatus}). 고객에게 계좌를 다시 확인한 뒤 토스페이먼츠 관리자 화면에서 환불 계좌를 수정해주세요.`,
      );
    }
    switch (outcome) {
      case 'VIRTUAL_ACCOUNT_ISSUED': {
        const due = payment.virtualAccountDueAt
          ? KST_FORMAT.format(payment.virtualAccountDueAt)
          : '';
        this.notify(
          order.recipientPhone,
          `[Gumato] 입금 계좌: ${bankName(payment.virtualAccountBankCode)} ${payment.virtualAccountNumber} / ${Number(payment.amount).toLocaleString()}원${due ? ` / ${due}까지` : ''} (주문번호 ${order.orderNumber})`,
        );
        break;
      }
      case 'PAID':
        await this.auditLogService.record('payment.confirm', 'system', payment.id, {
          amount: Number(payment.amount),
          method: payment.method,
        });
        if (payment.method === PaymentMethod.VIRTUAL_ACCOUNT) {
          this.notify(
            order.recipientPhone,
            `[Gumato] 입금이 확인되었습니다. 곧 상품을 준비해 보내드릴게요. (주문번호 ${order.orderNumber})`,
          );
        }
        break;
      case 'CAPTURED_AFTER_CANCEL':
        await this.compensateCapturedAfterCancel(payment);
        break;
      case 'DEPOSIT_REVERSED':
        this.alertService.notifyAdmins(
          '입금 취소(은행 오류)',
          holdApplied
            ? `주문 ${order.orderNumber}의 가상계좌 입금이 은행 측에서 취소되어 "결제 보류"로 발송을 막았습니다. 다시 입금되면 자동으로 풀립니다. 토스페이먼츠 관리자 화면에서 확인해주세요.`
            : `주문 ${order.orderNumber}의 가상계좌 입금이 은행 측에서 취소되었는데 이미 발송된 주문입니다. 고객에게 연락해 결제를 확인해주세요.`,
        );
        break;
      case 'HOLD_RELEASED':
        this.alertService.notifyAdmins(
          '결제 보류 해제',
          `주문 ${order.orderNumber}의 결제가 다시 확인되어 결제 보류를 풀었습니다. 발송을 진행해도 됩니다.`,
        );
        break;
      case 'REFUND_SYNCED':
        // 토스 관리자 화면 등에서 직접 전액 취소한 경우, 발송 전 주문은 함께 취소(재고 복구)합니다.
        if (payment.status === PaymentStatus.REFUNDED) {
          await this.afterExternalFullRefund(payment);
        }
        break;
      default:
        break;
    }
  }

  // 이미 취소된 주문에 돈이 들어온 경우입니다. 카드는 바로 자동 환불하고, 가상계좌는
  // 돌려보낼 계좌를 모르므로 "환불 요청" 상태로 표시하고 관리자에게 알립니다.
  private async compensateCapturedAfterCancel(payment: Payment): Promise<void> {
    if (payment.method === PaymentMethod.CARD) {
      try {
        const result = await this.refundService.refund(payment.id, {
          reason: '취소된 주문의 결제 자동 취소',
          reasonCategory: CancellationReasonCategory.OTHER,
          actorEmail: 'system',
        });
        if (result.status === 'DONE') {
          return;
        }
      } catch (error) {
        Sentry.captureException(error);
      }
      this.alertService.notifyAdmins(
        '취소된 주문에 카드 결제 승인',
        `주문 ${payment.order.orderNumber}이 취소된 뒤 카드 결제가 승인되어 자동 결제취소를 시도했지만 완료를 확인하지 못했습니다. 관리자 화면에서 환불 상태를 확인해주세요.`,
      );
      return;
    }

    await this.paymentRepository.update(payment.id, {
      refundRequestedAt: new Date(),
      refundRequestReason: '취소된 주문에 입금됨 — 고객 환불계좌 확인 후 환불 필요',
      refundRequestReasonCategory: CancellationReasonCategory.OTHER,
    });
    // 고객이 주문조회 화면에서 환불받을 계좌를 직접 입력하면 바로 자동 환불됩니다.
    this.notify(
      payment.order.recipientPhone,
      `[Gumato] 취소된 주문(${payment.order.orderNumber})에 입금이 확인되었어요. 주문 조회 화면에서 환불받을 계좌를 입력해주시면 바로 돌려드릴게요.`,
    );
    this.alertService.notifyAdmins(
      '취소된 주문에 입금',
      `주문 ${payment.order.orderNumber}(연락처 ${payment.order.recipientPhone})이 취소된 뒤 ${Number(payment.amount).toLocaleString()}원이 입금되었습니다. 고객에게 환불계좌를 받아 관리자 화면에서 환불해주세요.`,
    );
  }

  private async afterExternalFullRefund(payment: Payment): Promise<void> {
    try {
      const order = await this.orderService.findByIdOrFail(payment.order.id);
      if (
        [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID, OrderStatus.PREPARING].includes(
          order.status,
        )
      ) {
        await this.orderService.cancelOrder(order.id, {
          reason: '결제사에서 전액 취소되어 자동 취소',
          reasonCategory: CancellationReasonCategory.OTHER,
          changedByEmail: 'system',
        });
      } else if ([OrderStatus.SHIPPED, OrderStatus.DELIVERED].includes(order.status)) {
        await this.orderService.markRefunded(order.id, 'system', '결제사에서 전액 취소');
      }
    } catch (error) {
      Sentry.captureException(error);
    }
  }

  // 웹훅을 놓쳤거나(서버 재시작 등) 승인 응답을 못 받은 결제를 토스 기준으로 맞춥니다.
  async reconcilePendingPayments(): Promise<void> {
    const payments = await this.paymentRepository.find({
      where: {
        status: PaymentStatus.PENDING,
        method: In(TOSS_PAYMENT_METHODS),
        providerPaymentKey: Not(IsNull()),
        updatedAt: LessThan(new Date(Date.now() - 60_000)),
      },
      take: 100,
    });
    for (const payment of payments) {
      try {
        await this.syncFromToss(payment);
      } catch (error) {
        this.logger.warn(`결제 대사 실패 (${payment.id}): ${String(error)}`);
      }
    }
  }

  // 하루 한 번, 최근 결제완료/환불 건을 토스 기준으로 다시 맞춥니다. 웹훅이 유실되면 토스
  // 관리자 화면에서 직접 한 취소나 가상계좌 환불 입금 실패를 알 방법이 없어서입니다.
  async reconcileRecentCapturedPayments(
    days = 30,
  ): Promise<{ checked: number; changed: number; failed: number }> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const payments = await this.paymentRepository.find({
      where: {
        method: In(TOSS_PAYMENT_METHODS),
        status: In([
          PaymentStatus.CONFIRMED,
          PaymentStatus.PARTIALLY_REFUNDED,
          PaymentStatus.REFUNDED,
        ]),
        providerPaymentKey: Not(IsNull()),
        confirmedAt: MoreThan(since),
      },
      take: 1000,
    });

    let changed = 0;
    let failed = 0;
    for (const payment of payments) {
      try {
        const { outcome, virtualAccountRefundFailed } = await this.syncFromToss(payment);
        if (outcome !== 'NOOP' || virtualAccountRefundFailed) {
          changed += 1;
        }
      } catch (error) {
        failed += 1;
        this.logger.warn(`일일 대사 실패 (${payment.id}): ${String(error)}`);
      }
    }
    if (changed > 0 || failed > 0) {
      this.alertService.notifyAdmins(
        '일일 결제 대사 결과',
        `최근 ${days}일 결제 ${payments.length}건을 토스와 대조했습니다. 상태가 바뀌어 반영한 건 ${changed}건, 확인하지 못한 건 ${failed}건입니다. 관리자 화면에서 해당 주문을 확인해주세요.`,
      );
    }
    return { checked: payments.length, changed, failed };
  }

  private notify(phone: string, message: string): void {
    void this.notificationService
      .send(phone, message)
      .catch((error) => Sentry.captureException(error));
  }
}
