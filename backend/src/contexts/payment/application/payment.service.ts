import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { Order } from '../../order/domain/order.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { GuestRequestRefundDto } from '../dto/guest-request-refund.dto';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

// 이 상태들은 아직 발송 전이라, 환불되면 자동으로 주문을 취소하고 재고를 복구해도 안전합니다.
// 발송/배송완료 이후에는 실물 반품 확인이 필요한 영역이라 자동으로 건드리지 않습니다.
const CANCELABLE_ON_REFUND: OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PAID,
  OrderStatus.PREPARING,
];

// 발송 전(PENDING_PAYMENT/PAID/PREPARING)에는 고객이 사유 제한 없이 주문취소를 쓸 수
// 있으므로, 이 "환불 요청"은 발송 이후에만 씁니다. 신선식품 특성상 단순변심 청약철회는
// 체크아웃 동의로 이미 제한해뒀지만, 하자·오배송은 전자상거래법상 그 제한의 예외라
// 발송 후에도 이 두 사유에 한해 소비자가 환불을 요청할 수 있어야 합니다.
const REFUNDABLE_AFTER_SHIPMENT: OrderStatus[] = [OrderStatus.SHIPPED, OrderStatus.DELIVERED];
const REFUND_REQUEST_ALLOWED_REASONS: CancellationReasonCategory[] = [
  CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
  CancellationReasonCategory.WRONG_ITEM_SHIPPED,
];
// 전자상거래법(하자 등에 의한 청약철회, 재화를 공급받은 날부터 3개월/그 사실을 안 날부터
// 30일 중 먼저 도래하는 기간)보다 보수적으로, 발송일 기준 30일로 운영합니다.
const REFUND_REQUEST_WINDOW_DAYS = 30;
import { PAYMENT_STRATEGIES, PaymentStrategy } from '../domain/payment-strategy.interface';
import { InitiatePaymentDto } from '../dto/initiate-payment.dto';
import { GuestInitiatePaymentDto } from '../dto/guest-initiate-payment.dto';
import { AuditLogService } from '../../audit-log/audit-log.service';

@Injectable()
export class PaymentService {
  constructor(
    @Inject(PAYMENT_STRATEGIES)
    private readonly strategies: PaymentStrategy[],
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly orderService: OrderService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async initiate(userId: string, dto: InitiatePaymentDto): Promise<Payment> {
    const order = await this.orderService.findByIdForUser(userId, dto.orderId);
    return this.initiateForOrder(order, dto.depositorName, dto.method);
  }

  async initiateForGuest(dto: GuestInitiatePaymentDto): Promise<Payment> {
    const order = await this.orderService.findByOrderNumberForGuest({
      orderNumber: dto.orderNumber,
      recipientPhone: dto.recipientPhone,
    });
    return this.initiateForOrder(order, dto.depositorName, dto.method);
  }

  private async initiateForOrder(
    order: Order,
    depositorName: string | undefined,
    method: PaymentMethod | undefined,
  ): Promise<Payment> {
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('결제 대기 상태의 주문이 아닙니다.');
    }

    const resolvedMethod = method ?? PaymentMethod.BANK_TRANSFER;
    // 무통장입금은 입금자명으로 실제 입금 여부를 대조해야 해서 필수지만, 카드 등
    // PG를 거치는 결제수단은 입금자명 개념이 없어 요구하지 않습니다.
    if (resolvedMethod === PaymentMethod.BANK_TRANSFER && !depositorName) {
      throw new BadRequestException('입금자명을 입력해주세요.');
    }

    const existingPayment = await this.paymentRepository.findOne({
      where: { order: { id: order.id } },
    });
    if (existingPayment) {
      // 중복 클릭/재시도로 같은 주문에 대해 두 번 요청된 경우, 기존 결제 요청을 그대로 돌려줍니다.
      if (existingPayment.status === PaymentStatus.PENDING) {
        return existingPayment;
      }
      throw new BadRequestException('이미 결제가 진행된 주문입니다.');
    }

    const strategy = this.resolveStrategy(resolvedMethod);
    try {
      return await strategy.initiate(order, {
        depositorName: depositorName ?? order.recipientName,
      });
    } catch (error) {
      // 동시에 두 요청이 이 지점까지 함께 도달한 경우를 대비한 DB 유니크 제약 충돌 처리
      if (this.isDuplicateOrderPaymentError(error)) {
        const winner = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
        if (winner) {
          return winner;
        }
      }
      throw error;
    }
  }

  private isDuplicateOrderPaymentError(error: unknown): boolean {
    const code = (error as { code?: string; driverError?: { code?: string } })?.driverError?.code;
    return code === 'ER_DUP_ENTRY';
  }

  async confirm(paymentId: string, actorEmail: string): Promise<Payment> {
    const payment = await this.findByIdOrFail(paymentId);
    if (payment.status !== PaymentStatus.PENDING) {
      throw new BadRequestException('입금 대기 상태의 결제만 확인 처리할 수 있습니다.');
    }
    // 자동만료 스케줄러가 아직 돌기 전이라도, 기한이 지난 주문은 확인 처리를 막습니다.
    if (payment.order.paymentDueAt && payment.order.paymentDueAt.getTime() < Date.now()) {
      throw new BadRequestException('입금 기한이 지난 주문입니다.');
    }

    const strategy = this.resolveStrategy(payment.method);
    const confirmed = await strategy.confirm(payment);
    // 환불(refund)과 동일하게, 관리자가 육안으로 확인하고 수동 승인하는 만큼 누가 언제
    // 확인했는지 감사로그에 남깁니다.
    await this.auditLogService.record('payment.confirm', actorEmail, paymentId, {
      amount: Number(payment.amount),
    });
    return confirmed;
  }

  // 건별로 독립적으로 처리합니다(하나가 실패해도 나머지는 계속 진행) — 입금 확인은
  // 입금자명 등을 관리자가 육안으로 대조해 승인하는 작업이라, 여러 건을 한 번에
  // 선택했을 때 이미 처리된 건이나 기한이 지난 건이 섞여 있어도 나머지 정상 건까지
  // 막히면 안 됩니다. 감사로그도 기존 confirm()과 동일하게 건당 하나씩 남습니다.
  async confirmBulk(
    paymentIds: string[],
    actorEmail: string,
  ): Promise<{ confirmed: string[]; failed: { paymentId: string; reason: string }[] }> {
    const confirmed: string[] = [];
    const failed: { paymentId: string; reason: string }[] = [];

    for (const paymentId of paymentIds) {
      try {
        await this.confirm(paymentId, actorEmail);
        confirmed.push(paymentId);
      } catch (error) {
        const reason = error instanceof Error ? error.message : '알 수 없는 오류';
        failed.push({ paymentId, reason });
      }
    }

    return { confirmed, failed };
  }

  // 카드(토스페이먼츠 위젯) 결제는 관리자가 아니라 결제위젯 리다이렉트 콜백에서
  // paymentKey를 받아 승인합니다. 관리자 수동확인(confirm)과는 별도 경로입니다.
  async confirmCardPayment(
    paymentId: string,
    paymentKey: string,
    amount: number,
  ): Promise<Payment> {
    const payment = await this.findByIdOrFail(paymentId);
    if (payment.method !== PaymentMethod.CARD) {
      throw new BadRequestException('카드 결제가 아닙니다.');
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new BadRequestException('이미 처리된 결제입니다.');
    }

    const strategy = this.resolveStrategy(PaymentMethod.CARD);
    return strategy.confirm(payment, { paymentKey, amount });
  }

  async refund(
    paymentId: string,
    reason: string,
    actorEmail: string,
    reasonCategory: CancellationReasonCategory,
    refundAccount?: string,
  ): Promise<Payment> {
    const payment = await this.findByIdOrFail(paymentId);
    if (payment.status !== PaymentStatus.CONFIRMED) {
      throw new BadRequestException('입금 확인이 완료된 결제만 환불 처리할 수 있습니다.');
    }

    const strategy = this.resolveStrategy(payment.method);
    const refunded = await strategy.refund(payment, reason, refundAccount);
    // strategy.refund()는 환불 자체(상태/금액/계좌)만 책임지므로, 분류값은 여기서
    // 별도로 갱신합니다(전략 인터페이스를 굳이 늘리지 않기 위함).
    refunded.refundReasonCategory = reasonCategory;
    await this.paymentRepository.update(paymentId, { refundReasonCategory: reasonCategory });
    await this.auditLogService.record('payment.refund', actorEmail, paymentId, {
      reason,
      reasonCategory,
      amount: Number(payment.amount),
      refundAccount: refundAccount ?? null,
    });

    // 아직 발송 전인 주문이 환불되면, 그대로 두면 매출/재고가 계속 잘못된 채로 남으므로
    // 기존 취소 로직(재고 복구 포함)을 그대로 재사용해 주문도 함께 취소합니다.
    if (CANCELABLE_ON_REFUND.includes(payment.order.status)) {
      await this.orderService.cancelOrderAsAdmin(
        payment.order.id,
        '결제 환불로 인한 자동 취소',
        actorEmail,
        reasonCategory,
      );
    }

    return refunded;
  }

  async requestRefundForUser(
    userId: string,
    orderId: string,
    reason: string,
    reasonCategory: CancellationReasonCategory,
  ): Promise<Payment> {
    const order = await this.orderService.findByIdForUser(userId, orderId);
    return this.requestRefund(order, reason, reasonCategory);
  }

  async requestRefundForGuest(dto: GuestRequestRefundDto): Promise<Payment> {
    const order = await this.orderService.findByOrderNumberForGuest({
      orderNumber: dto.orderNumber,
      recipientPhone: dto.recipientPhone,
    });
    return this.requestRefund(order, dto.reason, dto.reasonCategory);
  }

  // 고객이 직접 접수하는 환불 요청입니다. 관리자가 사유/증빙을 확인한 뒤 기존
  // refund()로 승인하거나 rejectRefundRequest()로 반려합니다(자동 환불되지 않음 —
  // 무통장입금은 PG가 없어 계좌이체를 사람이 직접 해야 하고, 카드도 오남용 방지를
  // 위해 관리자 확인을 거칩니다).
  private async requestRefund(
    order: Order,
    reason: string,
    reasonCategory: CancellationReasonCategory,
  ): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    if (payment.status !== PaymentStatus.CONFIRMED) {
      throw new BadRequestException('결제가 확인된 주문만 환불을 요청할 수 있습니다.');
    }
    if (payment.refundRequestedAt) {
      throw new BadRequestException('이미 접수되어 검토 중인 환불 요청이 있습니다.');
    }

    if (!REFUNDABLE_AFTER_SHIPMENT.includes(order.status)) {
      throw new BadRequestException('발송 전 주문은 환불 요청 대신 주문취소를 이용해주세요.');
    }
    if (!REFUND_REQUEST_ALLOWED_REASONS.includes(reasonCategory)) {
      throw new BadRequestException(
        '발송 후에는 파손/불량 또는 오배송으로 받은 경우에만 환불을 요청할 수 있습니다.',
      );
    }
    if (!order.shippedAt) {
      throw new BadRequestException(
        '발송 정보가 없어 환불 요청 가능 기간을 확인할 수 없습니다. 고객센터로 문의해주세요.',
      );
    }
    const deadline = new Date(order.shippedAt);
    deadline.setDate(deadline.getDate() + REFUND_REQUEST_WINDOW_DAYS);
    if (Date.now() > deadline.getTime()) {
      throw new BadRequestException(
        `환불 요청 가능 기간(발송 후 ${REFUND_REQUEST_WINDOW_DAYS}일)이 지났습니다. 고객센터로 문의해주세요.`,
      );
    }

    payment.refundRequestedAt = new Date();
    payment.refundRequestReason = reason;
    payment.refundRequestReasonCategory = reasonCategory;
    return this.paymentRepository.save(payment);
  }

  // 관리자가 고객의 환불 요청을 반려합니다. 승인은 기존 refund()를 그대로 재사용합니다
  // (반려와 승인의 절차가 다를 이유가 없고, refund()가 이미 감사로그·주문취소까지 처리함).
  async rejectRefundRequest(
    paymentId: string,
    actorEmail: string,
    adminNote?: string,
  ): Promise<Payment> {
    const payment = await this.findByIdOrFail(paymentId);
    if (!payment.refundRequestedAt) {
      throw new BadRequestException('대기 중인 환불 요청이 없습니다.');
    }

    payment.refundRequestedAt = null;
    payment.refundRequestReason = null;
    payment.refundRequestReasonCategory = null;
    const saved = await this.paymentRepository.save(payment);

    await this.auditLogService.record('payment.refund_request_reject', actorEmail, paymentId, {
      adminNote: adminNote ?? null,
    });
    return saved;
  }

  private async findByIdOrFail(paymentId: string): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { id: paymentId } });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    return payment;
  }

  // 주문 목록 화면이 페이지네이션된 이후로는 화면에 보이는 주문들의 결제 정보만
  // 필요하므로, orderIds가 비어있으면 예전처럼 전체를 다 조회하지 않고 빈 배열을 반환합니다.
  async findAllForAdmin(orderIds: string[]): Promise<Payment[]> {
    if (orderIds.length === 0) {
      return [];
    }
    return this.paymentRepository.find({
      where: { order: { id: In(orderIds) } },
      order: { createdAt: 'DESC' },
    });
  }

  private resolveStrategy(method: PaymentMethod): PaymentStrategy {
    const strategy = this.strategies.find((candidate) => candidate.method === method);
    if (!strategy) {
      throw new BadRequestException(`지원하지 않는 결제 수단입니다: ${method}`);
    }
    return strategy;
  }
}
