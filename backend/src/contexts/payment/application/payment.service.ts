import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod, PG_PAYMENT_METHODS } from '../domain/payment-method.enum';
import { CAPTURED_PAYMENT_STATUSES, PaymentStatus } from '../domain/payment-status.enum';
import { Order } from '../../order/domain/order.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { NicepayClient } from '../infrastructure/nicepay/nicepay.client';
import { NicepayAuthResult } from '../infrastructure/nicepay/nicepay.types';
import { PgApiError, PgPayment, PgUnknownResultError } from '../infrastructure/pg/pg-payment.types';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentStateService } from './payment-state.service';
import { PaymentRefundService, RefundAccountInput } from './payment-refund.service';
import { PaymentAlertService } from './payment-alert.service';
import { PgCheckoutDto } from '../dto/payment-response.dto';

// 발송 전(PENDING_PAYMENT/PAID/PREPARING)에는 주문취소가 바로 환불까지 처리하므로, 이
// "환불 요청"은 발송 이후에만 씁니다. 신선식품 특성상 단순변심 청약철회는 체크아웃 동의로
// 제한해뒀지만, 하자·오배송은 전자상거래법상 그 제한의 예외라 발송 후에도 이 두 사유에
// 한해 소비자가 환불을 요청할 수 있어야 합니다.
const REFUNDABLE_AFTER_SHIPMENT: OrderStatus[] = [OrderStatus.SHIPPED, OrderStatus.DELIVERED];
const REFUND_REQUEST_ALLOWED_REASONS: CancellationReasonCategory[] = [
  CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
  CancellationReasonCategory.WRONG_ITEM_SHIPPED,
];
// 전자상거래법(하자 등에 의한 청약철회, 재화를 공급받은 날부터 3개월/그 사실을 안 날부터
// 30일 중 먼저 도래하는 기간)보다 보수적으로, 발송일 기준 30일로 운영합니다.
const REFUND_REQUEST_WINDOW_DAYS = 30;

export interface InitiatedPayment {
  payment: Payment;
  checkout?: PgCheckoutDto;
}

// 결제창 결과(returnUrl) 처리 결과입니다. 컨트롤러가 이 값으로 프론트 결과 페이지로 보냅니다.
export interface PgReturnResult {
  orderId: string | null;
  ok: boolean;
  message?: string;
}

@Injectable()
export class PaymentService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly orderService: OrderService,
    private readonly auditLogService: AuditLogService,
    private readonly configService: ConfigService,
    private readonly pgClient: NicepayClient,
    private readonly stateService: PaymentStateService,
    private readonly reconcileService: PaymentReconcileService,
    private readonly refundService: PaymentRefundService,
    private readonly alertService: PaymentAlertService,
  ) {}

  async initiate(
    userId: string,
    orderId: string,
    method: PaymentMethod | undefined,
    depositorName: string | undefined,
  ): Promise<InitiatedPayment> {
    const order = await this.orderService.findByIdForUser(userId, orderId);
    return this.initiateForOrder(order, method, depositorName);
  }

  async initiateForGuest(
    identity: { orderNumber: string; recipientPhone: string },
    method: PaymentMethod | undefined,
    depositorName: string | undefined,
  ): Promise<InitiatedPayment> {
    const order = await this.orderService.findByOrderNumberForGuest(identity);
    return this.initiateForOrder(order, method, depositorName);
  }

  // 결제를 시작합니다. 같은 주문으로 다시 부르면(결제창을 닫았다가 재시도, 결제수단 변경)
  // 기존 결제 행을 재사용하되 결제사 주문 ID(providerOrderId)는 새로 발급합니다.
  private async initiateForOrder(
    order: Order,
    requestedMethod: PaymentMethod | undefined,
    depositorName: string | undefined,
  ): Promise<InitiatedPayment> {
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('결제 대기 상태의 주문이 아닙니다.');
    }

    const method = requestedMethod ?? PaymentMethod.VIRTUAL_ACCOUNT;
    if (method === PaymentMethod.BANK_TRANSFER) {
      if (!this.configService.get<boolean>('payment.bankTransferEnabled')) {
        throw new BadRequestException(
          '무통장입금은 더 이상 지원하지 않습니다. 가상계좌 또는 카드로 결제해주세요.',
        );
      }
      if (!depositorName) {
        throw new BadRequestException('입금자명을 입력해주세요.');
      }
    } else if (!this.pgClient.isConfigured()) {
      throw new ServiceUnavailableException('온라인 결제가 아직 설정되지 않았습니다.');
    }

    let existing = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
    if (existing && existing.status === PaymentStatus.PENDING && existing.providerPaymentKey) {
      // 이전 시도가 결제사에서 이미 승인/입금됐을 수 있으니 확인 후 진행합니다.
      existing = (await this.reconcileService.syncFromPg(existing)).payment;
    }

    if (existing) {
      if (CAPTURED_PAYMENT_STATUSES.includes(existing.status)) {
        throw new BadRequestException('이미 결제가 완료된 주문입니다.');
      }
      if (existing.status !== PaymentStatus.PENDING) {
        throw new BadRequestException('취소된 결제입니다. 새로 주문해주세요.');
      }
      if (existing.providerStatus === 'WAITING_FOR_DEPOSIT') {
        if (method === PaymentMethod.VIRTUAL_ACCOUNT) {
          return { payment: existing };
        }
        throw new BadRequestException(
          '이미 가상계좌가 발급된 주문입니다. 발급된 계좌로 입금하시거나, 주문을 취소한 뒤 다시 주문해주세요.',
        );
      }
      if (
        existing.method === PaymentMethod.BANK_TRANSFER &&
        method === PaymentMethod.BANK_TRANSFER
      ) {
        return { payment: existing };
      }
    }

    const attempt = this.paymentRepository.create({
      ...(existing ?? {}),
      order,
      method,
      status: PaymentStatus.PENDING,
      amount: order.totalAmount,
      depositorName: depositorName || order.recipientName,
      confirmedAt: null,
      providerOrderId: PG_PAYMENT_METHODS.includes(method) ? randomUUID() : null,
      providerPaymentKey: null,
      providerStatus: null,
      virtualAccountBankCode: null,
      virtualAccountNumber: null,
      virtualAccountHolder: null,
      virtualAccountDueAt: null,
    });

    let saved: Payment;
    try {
      saved = await this.paymentRepository.save(attempt);
    } catch (error) {
      // 동시에 두 요청이 이 지점까지 함께 도달한 경우(주문당 결제 1건 유니크 제약)
      if (this.isDuplicateEntryError(error)) {
        const winner = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
        if (winner) {
          return { payment: winner, checkout: this.buildCheckout(order, winner) };
        }
      }
      throw error;
    }

    // 결제수단별로 재고를 붙잡아둘 기한을 다시 잡습니다. 가상계좌는 발급되면 입금기한으로
    // 한 번 더 바뀝니다.
    const holdMinutes = this.configService.get<number>('payment.cardPaymentHoldMinutes') ?? 30;
    const dueHours = this.configService.get<number>('order.paymentDueHours') ?? 24;
    const dueAt =
      method === PaymentMethod.BANK_TRANSFER
        ? new Date(Date.now() + dueHours * 60 * 60 * 1000)
        : new Date(Date.now() + holdMinutes * 60 * 1000);
    await this.orderService.setPaymentDueAt(order.id, dueAt);

    return { payment: saved, checkout: this.buildCheckout(order, saved) };
  }

  // 프론트 결제 화면이 온라인 결제 가능 여부와 테스트 모드 안내를 정할 때 씁니다.
  getPublicConfig(): {
    onlinePaymentEnabled: boolean;
    testMode: boolean;
    bankTransferEnabled: boolean;
  } {
    return {
      onlinePaymentEnabled: this.pgClient.isConfigured(),
      testMode: this.pgClient.isSandbox(),
      bankTransferEnabled: Boolean(this.configService.get<boolean>('payment.bankTransferEnabled')),
    };
  }

  private buildCheckout(order: Order, payment: Payment): PgCheckoutDto | undefined {
    if (!payment.providerOrderId) {
      return undefined;
    }
    const items = order.items ?? [];
    const rawName =
      items.length > 1
        ? `${items[0].productName} 외 ${items.length - 1}건`
        : (items[0]?.productName ?? `주문 ${order.orderNumber}`);
    // 나이스페이 상품명은 40byte까지이고 큰따옴표·파이프(|)는 쓸 수 없습니다.
    const goodsName = rawName.replace(/["|¦]/g, '-').slice(0, 20);
    return {
      clientId: this.pgClient.clientId(),
      orderId: payment.providerOrderId,
      amount: Number(payment.amount),
      goodsName,
      buyerName: order.recipientName.slice(0, 30),
      buyerEmail: order.recipientEmail ?? order.user?.email ?? null,
      buyerTel: order.recipientPhone.replace(/[^0-9]/g, ''),
      vbankHolder: (this.configService.get<string>('payment.vbankHolder') ?? 'Gumato').slice(0, 40),
      vbankValidHours: this.configService.get<number>('payment.virtualAccountValidHours') ?? 24,
      // 미가공 농산물은 부가세 면세입니다. 면세 전용 계약이 아니면 면세 금액을 보내야 과세로
      // 잡히지 않습니다(NICEPAY_SEND_TAX_FREE_AMOUNT).
      taxFreeAmt: this.configService.get<boolean>('payment.sendTaxFreeAmount')
        ? Number(payment.amount)
        : undefined,
      returnPath: '/api/payments/nicepay/return',
      testMode: this.pgClient.isSandbox(),
    };
  }

  // 나이스페이 결제창이 인증을 마치고 returnUrl로 POST한 결과를 처리합니다(Server 승인 모델).
  // 인증만으로는 돈이 빠지지 않으며, 여기서 승인 API를 불러야 결제가 확정됩니다. 카드는
  // 여기서 결제가 끝나고, 가상계좌는 계좌가 발급됩니다(입금은 웹훅으로 확인).
  // 브라우저가 보낸 값이라 조작될 수 있으므로 서명·금액·주문을 모두 서버 값과 대조합니다.
  async approveFromReturn(auth: NicepayAuthResult): Promise<PgReturnResult> {
    const orderId = typeof auth.orderId === 'string' && auth.orderId ? auth.orderId : null;
    try {
      await this.approveAuthorized(auth, orderId);
      return { orderId, ok: true };
    } catch (error) {
      const message =
        error instanceof Error && 'getStatus' in error
          ? error.message
          : '결제 처리 중 문제가 발생했습니다.';
      if (!(error instanceof BadRequestException) && !(error instanceof NotFoundException)) {
        // 예상 못 한 오류도 결과 페이지로 보내야 고객이 빈 화면을 보지 않습니다.
        Sentry.captureException(error);
      }
      return { orderId, ok: false, message };
    }
  }

  private async approveAuthorized(
    auth: NicepayAuthResult,
    providerOrderId: string | null,
  ): Promise<Payment> {
    if (auth.authResultCode !== '0000') {
      // 고객이 결제창을 닫았거나 카드사 인증에 실패했습니다. 돈은 움직이지 않았습니다.
      throw new BadRequestException(auth.authResultMsg || '결제가 취소되었습니다.');
    }
    const { tid, amount, authToken, signature, clientId } = auth;
    if (!providerOrderId || !tid || !amount || !authToken || !signature || !/^\d+$/.test(amount)) {
      throw new BadRequestException('결제 정보가 올바르지 않습니다.');
    }
    if (clientId !== this.pgClient.clientId()) {
      throw new BadRequestException('결제 정보가 올바르지 않습니다.');
    }
    if (!this.pgClient.verifyAuthSignature(authToken, amount, signature)) {
      throw new BadRequestException('결제 정보 검증에 실패했습니다.');
    }

    const payment = await this.paymentRepository.findOne({ where: { providerOrderId } });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    // 브라우저가 보낸 금액이 서버에 저장된 주문 금액과 같아야 승인합니다.
    if (Number(payment.amount) !== Number(amount)) {
      throw new BadRequestException('결제 금액이 일치하지 않습니다.');
    }
    if (
      payment.providerPaymentKey === tid &&
      (CAPTURED_PAYMENT_STATUSES.includes(payment.status) ||
        payment.providerStatus === 'WAITING_FOR_DEPOSIT')
    ) {
      return payment;
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new BadRequestException('이미 처리된 결제입니다.');
    }
    // 결제창에 있는 사이 주문이 취소됐다면 승인하지 않습니다(돈이 빠져나가기 전에 멈춤).
    if (payment.order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        '주문이 취소되어 결제를 진행할 수 없습니다. 다시 주문해주세요.',
      );
    }

    // 승인 결과를 못 받더라도 대사 크론이 이 거래 번호로 결제사에 물어볼 수 있게 먼저 저장합니다.
    await this.paymentRepository.update(payment.id, { providerPaymentKey: tid });

    let pg: PgPayment;
    try {
      pg = await this.pgClient.approve(tid, Number(payment.amount));
    } catch (error) {
      pg = await this.recoverApprove(error, tid);
    }
    await this.rejectMismatchedApproval(payment, providerOrderId, pg);

    const { payment: synced, outcome } = await this.reconcileService.applyAndHandle(payment.id, pg);
    if (outcome === 'CAPTURED_AFTER_CANCEL') {
      throw new BadRequestException(
        '주문이 이미 취소된 상태라 결제를 자동으로 취소했습니다. 다시 주문해주세요.',
      );
    }
    if (!CAPTURED_PAYMENT_STATUSES.includes(synced.status) && pg.status !== 'WAITING_FOR_DEPOSIT') {
      throw new BadRequestException('결제가 완료되지 않았습니다. 다시 시도해주세요.');
    }
    await this.auditLogService.record('payment.pg_approve', 'customer', payment.id, {
      method: payment.method,
      pgStatus: pg.status,
      amount: Number(payment.amount),
    });
    return synced;
  }

  // 인증 결과의 서명에는 주문 ID가 들어가지 않습니다. 그래서 다른 주문(같은 금액)의 인증 결과를
  // 이 주문의 returnUrl로 바꿔 보내면, 승인은 되지만 결제사 기록상 다른 주문의 거래가 됩니다.
  // 그대로 두면 돈은 빠졌는데 어느 주문에도 반영되지 않으므로 즉시 결제를 취소하고 알립니다.
  private async rejectMismatchedApproval(
    payment: Payment,
    providerOrderId: string,
    pg: PgPayment,
  ): Promise<void> {
    if (pg.orderId === providerOrderId && Number(pg.totalAmount) === Number(payment.amount)) {
      return;
    }
    await this.paymentRepository.update(payment.id, { providerPaymentKey: null });
    let canceled = false;
    if (['DONE', 'WAITING_FOR_DEPOSIT'].includes(pg.status)) {
      try {
        await this.pgClient.cancel(
          pg.transactionId,
          { reason: '주문 정보 불일치로 자동 취소' },
          `mismatch-${pg.transactionId}`,
        );
        canceled = true;
      } catch (error) {
        Sentry.captureException(error);
      }
    }
    this.alertService.notifyAdmins(
      '주문과 맞지 않는 결제 승인',
      `주문 ${payment.order.orderNumber}의 결제창 결과로 다른 주문의 거래가 승인되었습니다. ${
        canceled
          ? '해당 거래는 자동으로 취소했습니다.'
          : '자동 취소를 확인하지 못했으니 나이스페이 가맹점 관리자 화면에서 거래를 확인해 취소해주세요.'
      }`,
    );
    throw new BadRequestException('결제 정보가 주문과 일치하지 않습니다. 다시 결제해주세요.');
  }

  private async recoverApprove(error: unknown, tid: string): Promise<PgPayment> {
    if (error instanceof PgUnknownResultError) {
      // 승인이 됐는지 모르므로 실패로 단정하지 않고 조회로 확인합니다. 조회도 안 되면 5분
      // 대사 크론이 저장해 둔 거래 번호로 다시 확인합니다.
      try {
        return await this.pgClient.getPayment(tid);
      } catch {
        throw new ServiceUnavailableException(
          '결제 결과를 확인하고 있습니다. 잠시 후 주문내역에서 결제 상태를 확인해주세요.',
        );
      }
    }
    if (error instanceof PgApiError) {
      // 같은 거래를 두 번 승인하려 한 경우 등은 이미 결제됐을 수 있어 한 번 더 확인합니다.
      const existing = await this.pgClient.getPayment(tid).catch(() => null);
      if (existing && ['DONE', 'WAITING_FOR_DEPOSIT'].includes(existing.status)) {
        return existing;
      }
      throw new BadRequestException(error.message);
    }
    throw error;
  }

  // 결제 결과 페이지가 보여줄 값입니다. 결제사 주문 ID(무작위 UUID)를 아는 사람만 볼 수 있고,
  // 결제 시도 후 하루가 지나면 조회할 수 없습니다(그 뒤로는 주문내역에서 확인).
  async findResultByProviderOrderId(providerOrderId: string): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { providerOrderId } });
    if (!payment || Date.now() - payment.updatedAt.getTime() > 24 * 60 * 60 * 1000) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    return payment;
  }

  // 수동 무통장입금(BANK_TRANSFER) 확인입니다. 관리자가 통장을 보고 직접 승인합니다.
  async confirmBankTransfer(paymentId: string, actorEmail: string): Promise<Payment> {
    const confirmed = await this.dataSource.transaction(async (manager) => {
      const payment = await this.stateService.lockPayment(manager, paymentId);
      if (payment.method !== PaymentMethod.BANK_TRANSFER) {
        throw new BadRequestException('무통장입금 결제만 수동으로 입금 확인할 수 있습니다.');
      }
      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException('입금 대기 상태의 결제만 확인 처리할 수 있습니다.');
      }
      if (payment.order.paymentDueAt && payment.order.paymentDueAt.getTime() < Date.now()) {
        throw new BadRequestException('입금 기한이 지난 주문입니다.');
      }
      await this.orderService.markPaidWithinTransaction(manager, payment.order.id, actorEmail);
      payment.status = PaymentStatus.CONFIRMED;
      payment.confirmedAt = new Date();
      return manager.save(Payment, payment);
    });
    await this.auditLogService.record('payment.confirm', actorEmail, paymentId, {
      amount: Number(confirmed.amount),
    });
    return confirmed;
  }

  // 건별로 독립적으로 처리합니다(하나가 실패해도 나머지는 계속 진행) — 입금 확인은
  // 입금자명 등을 관리자가 육안으로 대조해 승인하는 작업이라, 여러 건을 한 번에
  // 선택했을 때 이미 처리된 건이나 기한이 지난 건이 섞여 있어도 나머지 정상 건까지
  // 막히면 안 됩니다. 감사로그도 confirmBankTransfer()와 동일하게 건당 하나씩 남습니다.
  async confirmBulk(
    paymentIds: string[],
    actorEmail: string,
  ): Promise<{ confirmed: string[]; failed: { paymentId: string; reason: string }[] }> {
    const confirmed: string[] = [];
    const failed: { paymentId: string; reason: string }[] = [];

    for (const paymentId of paymentIds) {
      try {
        await this.confirmBankTransfer(paymentId, actorEmail);
        confirmed.push(paymentId);
      } catch (error) {
        const reason = error instanceof Error ? error.message : '알 수 없는 오류';
        failed.push({ paymentId, reason });
      }
    }

    return { confirmed, failed };
  }

  async requestRefundForUser(
    userId: string,
    orderId: string,
    input: RefundRequestInput,
  ): Promise<Payment> {
    const order = await this.orderService.findByIdForUser(userId, orderId);
    return this.requestRefund(order, input);
  }

  async requestRefundForGuest(
    identity: { orderNumber: string; recipientPhone: string },
    input: RefundRequestInput,
  ): Promise<Payment> {
    const order = await this.orderService.findByOrderNumberForGuest(identity);
    return this.requestRefund(order, input);
  }

  // 고객이 직접 접수하는 발송 후 환불 요청입니다. 관리자가 사유/증빙을 확인한 뒤 환불(승인)
  // 하거나 반려합니다(오남용 방지를 위해 자동 환불하지 않음).
  private async requestRefund(order: Order, input: RefundRequestInput): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    if (!CAPTURED_PAYMENT_STATUSES.includes(payment.status)) {
      throw new BadRequestException('결제가 확인된 주문만 환불을 요청할 수 있습니다.');
    }
    if (payment.refundRequestedAt) {
      throw new BadRequestException('이미 접수되어 검토 중인 환불 요청이 있습니다.');
    }

    if (!REFUNDABLE_AFTER_SHIPMENT.includes(order.status)) {
      throw new BadRequestException('발송 전 주문은 환불 요청 대신 주문취소를 이용해주세요.');
    }
    if (!REFUND_REQUEST_ALLOWED_REASONS.includes(input.reasonCategory)) {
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
    if (payment.method === PaymentMethod.VIRTUAL_ACCOUNT && !input.refundAccount) {
      throw new BadRequestException('가상계좌 결제는 환불받을 계좌를 함께 입력해주세요.');
    }

    payment.refundRequestedAt = new Date();
    payment.refundRequestReason = input.reason;
    payment.refundRequestReasonCategory = input.reasonCategory;
    payment.refundRequestBankCode = input.refundAccount?.bankCode ?? null;
    payment.refundRequestAccountNumber = input.refundAccount?.accountNumber ?? null;
    payment.refundRequestAccountHolder = input.refundAccount?.holderName ?? null;
    payment.refundRequestRejectedAt = null;
    payment.refundRequestRejectNote = null;
    return this.paymentRepository.save(payment);
  }

  async submitRefundAccountForUser(
    userId: string,
    orderId: string,
    account: RefundAccountInput,
  ): Promise<Payment> {
    const order = await this.orderService.findByIdForUser(userId, orderId);
    return this.refundCanceledOrderPayment(order, account);
  }

  async submitRefundAccountForGuest(
    identity: { orderNumber: string; recipientPhone: string },
    account: RefundAccountInput,
  ): Promise<Payment> {
    const order = await this.orderService.findByOrderNumberForGuest(identity);
    return this.refundCanceledOrderPayment(order, account);
  }

  // 이미 취소된 주문에 가상계좌 입금이 들어온 경우(취소 직후 입금 등), 고객이 환불받을 계좌를
  // 직접 입력하면 바로 자동 환불합니다. 예전에는 관리자가 고객에게 연락해 계좌를 받아야 했습니다.
  private async refundCanceledOrderPayment(
    order: Order,
    account: RefundAccountInput,
  ): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { order: { id: order.id } } });
    if (
      !payment ||
      order.status !== OrderStatus.CANCELED ||
      !CAPTURED_PAYMENT_STATUSES.includes(payment.status)
    ) {
      throw new BadRequestException('환불할 입금 내역이 없는 주문입니다.');
    }
    const result = await this.refundService.refund(payment.id, {
      reason: '취소된 주문에 들어온 입금 환불',
      reasonCategory: CancellationReasonCategory.OTHER,
      actorEmail: 'customer',
      refundReceiveAccount: account,
    });
    return result.payment;
  }

  // 관리자가 고객의 환불 요청을 반려합니다. 반려 사실과 메모는 결제에 남기고(고객 화면에
  // 표시), 받아둔 환불계좌는 지웁니다.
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
    payment.refundRequestBankCode = null;
    payment.refundRequestAccountNumber = null;
    payment.refundRequestAccountHolder = null;
    payment.refundRequestRejectedAt = new Date();
    payment.refundRequestRejectNote = adminNote ?? null;
    const saved = await this.paymentRepository.save(payment);

    await this.auditLogService.record('payment.refund_request_reject', actorEmail, paymentId, {
      adminNote: adminNote ?? null,
    });
    return saved;
  }

  async findForUserOrders(userId: string): Promise<Payment[]> {
    return this.paymentRepository.find({
      where: { order: { user: { id: userId } } },
      order: { createdAt: 'DESC' },
    });
  }

  async findForGuestOrder(identity: {
    orderNumber: string;
    recipientPhone: string;
  }): Promise<Payment | null> {
    const order = await this.orderService.findByOrderNumberForGuest(identity);
    return this.paymentRepository.findOne({ where: { order: { id: order.id } } });
  }

  async findByIdOrFail(paymentId: string): Promise<Payment> {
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
      relations: { cancellations: true },
      order: { createdAt: 'DESC' },
    });
  }

  private isDuplicateEntryError(error: unknown): boolean {
    const code = (error as { code?: string; driverError?: { code?: string } })?.driverError?.code;
    return code === 'ER_DUP_ENTRY';
  }
}

export interface RefundRequestInput {
  reason: string;
  reasonCategory: CancellationReasonCategory;
  refundAccount?: RefundAccountInput;
}
