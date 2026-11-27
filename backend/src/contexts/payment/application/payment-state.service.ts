import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { PaymentStatus, CAPTURED_PAYMENT_STATUSES } from '../domain/payment-status.enum';
import {
  PaymentCancellation,
  PaymentCancellationStatus,
} from '../domain/payment-cancellation.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { Order } from '../../order/domain/order.entity';
import { OrderService } from '../../order/order.service';
import { PgPayment } from '../infrastructure/pg/pg-payment.types';

// 가상계좌 입금 마감 직후 들어온 입금 웹훅이 자동취소 크론과 겹치지 않도록 주문 기한을
// 가상계좌 기한보다 조금 뒤로 잡습니다.
const VIRTUAL_ACCOUNT_DUE_GRACE_MS = 10 * 60 * 1000;

export type PaymentSyncOutcome =
  // 변화 없음(이미 반영된 상태를 다시 받은 경우 등)
  | 'NOOP'
  // 결제 완료 반영(카드 승인 / 가상계좌 입금 확인)
  | 'PAID'
  // 가상계좌 발급 반영
  | 'VIRTUAL_ACCOUNT_ISSUED'
  // 결제사 쪽 취소/환불 내역을 우리 쪽에 반영
  | 'REFUND_SYNCED'
  // 결제 전 취소(가상계좌 발급 취소 등) 반영
  | 'VOIDED'
  // 이미 취소된 주문인데 돈이 들어온 경우 → 자동 환불(카드) 또는 관리자 처리(가상계좌) 필요
  | 'CAPTURED_AFTER_CANCEL'
  // 입금 확인 후 은행 측 오류로 입금이 취소된 경우 → 발송 전이면 결제 보류, 관리자 확인 필요
  | 'DEPOSIT_REVERSED'
  // 결제 보류 중이던 주문의 결제가 다시 확인되어 보류를 풀었음
  | 'HOLD_RELEASED';

// 가상계좌 환불이 접수된 뒤 고객 계좌로 입금되지 못한 상태입니다.
const VIRTUAL_ACCOUNT_REFUND_FAILED = ['FAILED', 'PARTIAL_FAILED'];
// 결제가 취소되면 발송을 막아야 하는(아직 출고 전인) 주문 상태입니다.
const HOLDABLE_ORDER_STATUSES: OrderStatus[] = [OrderStatus.PAID, OrderStatus.PREPARING];

export interface PaymentSyncResult {
  payment: Payment;
  outcome: PaymentSyncOutcome;
  // 이번 반영에서 가상계좌 환불 입금 실패를 처음 발견했는지(알림은 한 번만 보냄)
  virtualAccountRefundFailed?: boolean;
  // DEPOSIT_REVERSED일 때 실제로 결제 보류를 걸었는지(이미 발송됐으면 false)
  holdApplied?: boolean;
}

// 결제사 결제 객체(승인 응답 / 조회 결과)를 우리 DB 상태에 반영합니다. 승인, 웹훅,
// 대사 크론이 모두 이 한 곳을 거치므로 같은 상태를 여러 번 받아도 결과가 같아야 합니다
// (멱등). 결제사는 웹훅을 재전송하고, 승인 응답과 웹훅이 거의 동시에 올 수도 있습니다.
// 알림·보상 같은 부수효과는 호출부(PaymentReconcileService)가 결과(outcome)를 보고 처리합니다.
@Injectable()
export class PaymentStateService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly orderService: OrderService,
    private readonly configService: ConfigService,
  ) {}

  async apply(paymentId: string, pg: PgPayment): Promise<PaymentSyncResult> {
    return this.dataSource.transaction(async (manager) => {
      const payment = await this.lockPayment(manager, paymentId);

      // 다른 주문의 결제 결과가 섞여 들어오거나(orderId 위조), 금액이 다르면 절대 반영하지
      // 않습니다. 승인 전에도 금액을 검증하지만 결제사가 돌려준 값으로 한 번 더 확인합니다.
      if (pg.orderId !== payment.providerOrderId) {
        throw new BadRequestException('결제 정보가 주문과 일치하지 않습니다.');
      }
      if (Number(pg.totalAmount) !== Number(payment.amount)) {
        throw new BadRequestException('결제 금액이 주문 금액과 일치하지 않습니다.');
      }

      payment.providerPaymentKey = pg.transactionId;
      payment.providerStatus = pg.status;

      const refundStatus = pg.virtualAccount?.refundStatus ?? null;
      let virtualAccountRefundFailed = false;
      if (refundStatus && refundStatus !== payment.providerRefundStatus) {
        virtualAccountRefundFailed = VIRTUAL_ACCOUNT_REFUND_FAILED.includes(refundStatus);
        payment.providerRefundStatus = refundStatus;
      }

      const { outcome, holdApplied } = await this.applyStatus(manager, payment, pg);
      const saved = await manager.save(Payment, payment);
      return { payment: saved, outcome, virtualAccountRefundFailed, holdApplied };
    });
  }

  private async applyStatus(
    manager: EntityManager,
    payment: Payment,
    pg: PgPayment,
  ): Promise<{ outcome: PaymentSyncOutcome; holdApplied?: boolean }> {
    switch (pg.status) {
      case 'WAITING_FOR_DEPOSIT':
        return this.applyWaitingForDeposit(manager, payment, pg);
      case 'DONE':
        return { outcome: await this.applyDone(manager, payment) };
      case 'CANCELED':
      case 'PARTIAL_CANCELED':
        return { outcome: await this.applyCanceled(manager, payment, pg) };
      default:
        // READY/FAILED/EXPIRED: 아직 결제가 안 됐거나 이 시도가 실패한 것입니다.
        // 주문은 그대로 두고, 고객이 다시 결제하면 새 시도(providerOrderId)로 진행합니다.
        return { outcome: 'NOOP' };
    }
  }

  private async applyWaitingForDeposit(
    manager: EntityManager,
    payment: Payment,
    pg: PgPayment,
  ): Promise<{ outcome: PaymentSyncOutcome; holdApplied?: boolean }> {
    if (CAPTURED_PAYMENT_STATUSES.includes(payment.status)) {
      // 입금 확인(DONE) 이후 은행 측 입금 오류로 다시 입금대기가 된 경우입니다. 돈이 실제로는
      // 없을 수 있으므로, 아직 출고 전이면 "결제 보류"를 걸어 발송을 막고 관리자에게 알립니다.
      // 주문 상태 자체는 되돌리지 않습니다(재입금되면 보류만 풀면 됨).
      if (payment.order.paymentHoldAt) {
        return { outcome: 'NOOP' };
      }
      let holdApplied = false;
      if (HOLDABLE_ORDER_STATUSES.includes(payment.order.status)) {
        await manager.update(
          Order,
          { id: payment.order.id, paymentHoldAt: IsNull() },
          { paymentHoldAt: new Date(), paymentHoldReason: '가상계좌 입금이 은행 측에서 취소됨' },
        );
        payment.order.paymentHoldAt = new Date();
        holdApplied = true;
      }
      return { outcome: 'DEPOSIT_REVERSED', holdApplied };
    }
    if (payment.status !== PaymentStatus.PENDING || !pg.virtualAccount) {
      return { outcome: 'NOOP' };
    }

    const alreadyIssued = payment.virtualAccountNumber === pg.virtualAccount.accountNumber;
    payment.virtualAccountBankCode = pg.virtualAccount.bankCode;
    payment.virtualAccountNumber = pg.virtualAccount.accountNumber;
    payment.virtualAccountHolder = pg.virtualAccount.holderName ?? null;
    payment.virtualAccountDueAt = this.virtualAccountDueAt(payment, pg, alreadyIssued);

    if (payment.virtualAccountDueAt) {
      await this.orderService.setPaymentDueAt(
        payment.order.id,
        new Date(payment.virtualAccountDueAt.getTime() + VIRTUAL_ACCOUNT_DUE_GRACE_MS),
        manager,
      );
    }
    return { outcome: alreadyIssued ? 'NOOP' : 'VIRTUAL_ACCOUNT_ISSUED' };
  }

  // 입금기한은 결제사 기한과 우리 기한(발급 시점 + VIRTUAL_ACCOUNT_VALID_HOURS) 중 이른 쪽입니다.
  // 결제사가 요청한 유효시간을 무시하고 기본값(D+7)으로 발급하는 경우가 있어(샌드박스 실측),
  // 그대로 따르면 미입금 주문이 일주일 동안 재고를 붙잡습니다. 우리 기한이 지나면 자동취소
  // 크론이 주문을 취소하면서 결제사 쪽 계좌도 무효로 만들어 뒤늦은 입금을 막습니다.
  private virtualAccountDueAt(
    payment: Payment,
    pg: PgPayment,
    alreadyIssued: boolean,
  ): Date | null {
    const validHours = this.configService.get<number>('payment.virtualAccountValidHours') ?? 24;
    const ourLimit =
      alreadyIssued && payment.virtualAccountDueAt
        ? payment.virtualAccountDueAt
        : new Date(Date.now() + validHours * 60 * 60 * 1000);
    const pgDue = pg.virtualAccount?.dueAt ?? null;
    return pgDue && pgDue.getTime() < ourLimit.getTime() ? pgDue : ourLimit;
  }

  private async applyDone(manager: EntityManager, payment: Payment): Promise<PaymentSyncOutcome> {
    if (payment.status === PaymentStatus.PENDING) {
      if (payment.order.status === OrderStatus.PENDING_PAYMENT) {
        await this.orderService.markPaidWithinTransaction(manager, payment.order.id, 'system');
        payment.status = PaymentStatus.CONFIRMED;
        payment.confirmedAt = new Date();
        return 'PAID';
      }
      // 결제창에 있는 사이 주문이 취소(자동만료/관리자 취소)됐는데 승인이 된 경우입니다.
      // 돈은 실제로 들어왔으므로 일단 결제완료로 기록하고, 호출부가 즉시 환불합니다.
      payment.status = PaymentStatus.CONFIRMED;
      payment.confirmedAt = new Date();
      return 'CAPTURED_AFTER_CANCEL';
    }
    if (payment.status === PaymentStatus.CANCELED) {
      // 우리가 결제를 무효로 처리한(가상계좌 발급 취소 실패 등) 뒤에 입금된 경우입니다.
      payment.status = PaymentStatus.CONFIRMED;
      payment.confirmedAt = new Date();
      return 'CAPTURED_AFTER_CANCEL';
    }
    if (CAPTURED_PAYMENT_STATUSES.includes(payment.status) && payment.order.paymentHoldAt) {
      // 입금 취소로 보류했던 주문에 결제가 다시 확인됐습니다.
      await manager.update(
        Order,
        { id: payment.order.id, paymentHoldAt: Not(IsNull()) },
        { paymentHoldAt: null, paymentHoldReason: null },
      );
      payment.order.paymentHoldAt = null;
      return 'HOLD_RELEASED';
    }
    return 'NOOP';
  }

  // 결제사 쪽 취소 내역을 기준으로 맞춥니다. 우리 API로 한 환불은 이미 반영돼 있고, 결제사
  // 관리자 화면에서 직접 취소한 건이나 결과를 몰랐던(타임아웃) 건이 여기서 채워집니다.
  private async applyCanceled(
    manager: EntityManager,
    payment: Payment,
    pg: PgPayment,
  ): Promise<PaymentSyncOutcome> {
    if (payment.status === PaymentStatus.PENDING) {
      payment.status = PaymentStatus.CANCELED;
      return 'VOIDED';
    }
    if (
      !CAPTURED_PAYMENT_STATUSES.includes(payment.status) &&
      payment.status !== PaymentStatus.REFUNDED
    ) {
      return 'NOOP';
    }

    const pgRefunded = Number(pg.totalAmount) - Number(pg.balanceAmount);
    if (pgRefunded <= Number(payment.refundedAmount)) {
      return 'NOOP';
    }

    const existing = await manager.find(PaymentCancellation, {
      where: { payment: { id: payment.id } },
      order: { createdAt: 'ASC' },
    });
    const knownTransactionKeys = new Set(
      existing
        .map((row) => row.providerTransactionKey)
        .filter((key): key is string => Boolean(key)),
    );
    const pending = existing.filter((row) => row.status === PaymentCancellationStatus.REQUESTED);

    for (const cancel of pg.cancels) {
      if (knownTransactionKeys.has(cancel.transactionId)) {
        continue;
      }
      // 결과를 몰랐던 우리 요청과 금액이 같으면 그 요청의 결과로 봅니다.
      const matchIndex = pending.findIndex((row) => Number(row.amount) === Number(cancel.amount));
      if (matchIndex >= 0) {
        const [match] = pending.splice(matchIndex, 1);
        match.status = PaymentCancellationStatus.DONE;
        match.providerTransactionKey = cancel.transactionId;
        match.completedAt = cancel.canceledAt ?? new Date();
        match.refundReceiveAccount = null;
        await manager.save(PaymentCancellation, match);
      } else {
        await manager.save(
          PaymentCancellation,
          manager.create(PaymentCancellation, {
            payment: { id: payment.id } as Payment,
            amount: Number(cancel.amount),
            reason: cancel.reason || '결제사 관리자 화면에서 직접 취소',
            reasonCategory: null,
            status: PaymentCancellationStatus.DONE,
            idempotencyKey: `external-${cancel.transactionId}`.slice(0, 64),
            providerTransactionKey: cancel.transactionId,
            failureCode: null,
            failureMessage: null,
            refundAccountMasked: null,
            actorEmail: 'nicepay',
            completedAt: cancel.canceledAt ?? new Date(),
          }),
        );
      }
      knownTransactionKeys.add(cancel.transactionId);
    }

    payment.refundedAmount = pgRefunded;
    payment.refundedAt = new Date();
    payment.status =
      Number(pg.balanceAmount) <= 0 ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED;
    if (!payment.refundReason) {
      payment.refundReason = pg.cancels[pg.cancels.length - 1]?.reason || null;
    }
    return 'REFUND_SYNCED';
  }

  async lockPayment(manager: EntityManager, paymentId: string): Promise<Payment> {
    // eager:true는 QueryBuilder에는 적용되지 않으므로 order 관계를 명시적으로 조인합니다.
    const payment = await manager
      .createQueryBuilder(Payment, 'payment')
      .leftJoinAndSelect('payment.order', 'order')
      .addSelect('payment.providerSecret')
      .setLock('pessimistic_write')
      .where('payment.id = :id', { id: paymentId })
      .getOne();
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }
    return payment;
  }
}
