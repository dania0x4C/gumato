import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, LessThan, Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { CAPTURED_PAYMENT_STATUSES, PaymentStatus } from '../domain/payment-status.enum';
import {
  PaymentCancellation,
  PaymentCancellationStatus,
} from '../domain/payment-cancellation.entity';
import { NicepayClient } from '../infrastructure/nicepay/nicepay.client';
import {
  PgApiError,
  PgPayment,
  PgRefundAccount,
  PgUnknownResultError,
} from '../infrastructure/pg/pg-payment.types';
import { describeRefundAccount } from '../dto/payment-response.dto';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { PaymentAlertService } from './payment-alert.service';

// 나이스페이가 "이미 취소됨/이미 요청됨/중복 요청"으로 거절하는 경우입니다(2013 취소 완료 거래,
// 2015 기 취소 요청, 2156 중복등록된 거래요청). 이전 요청이 실제로 처리됐을 수 있으므로 실패로
// 단정하지 않고 거래 조회로 확인합니다.
const ALREADY_CANCELED_CODES = ['2013', '2015', '2156'];
// 결과를 모르는 환불 요청을 이 시간 동안 재시도해도 결론이 안 나면 관리자에게 넘깁니다.
const PENDING_CANCELLATION_GIVE_UP_MS = 24 * 60 * 60 * 1000;

export interface RefundAccountInput {
  bankCode: string;
  accountNumber: string;
  holderName: string;
}

export interface RefundInput {
  // 생략하면 남은 금액 전액입니다.
  amount?: number;
  reason: string;
  reasonCategory: CancellationReasonCategory | null;
  actorEmail: string;
  refundReceiveAccount?: RefundAccountInput;
  // 수동 무통장입금 환불 시 관리자가 돈을 보낸 계좌(자유 텍스트)
  manualRefundAccount?: string;
}

export interface RefundResult {
  payment: Payment;
  // DONE: 환불 완료 / PENDING: 결제사 응답을 못 받아 확인 중(대사 크론이 마무리)
  status: 'DONE' | 'PENDING';
}

@Injectable()
export class PaymentRefundService {
  private readonly logger = new Logger(PaymentRefundService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(PaymentCancellation)
    private readonly cancellationRepository: Repository<PaymentCancellation>,
    private readonly pgClient: NicepayClient,
    private readonly auditLogService: AuditLogService,
    private readonly alertService: PaymentAlertService,
    private readonly configService: ConfigService,
  ) {}

  // 돈이 들어온 결제(CONFIRMED/PARTIALLY_REFUNDED)를 환불합니다. 순서가 중요합니다.
  // 1) 잠금을 걸고 금액을 검증한 뒤 "요청" 행을 먼저 커밋합니다 — 결제사 호출 중 서버가 죽어도
  //    무엇을 요청했는지(멱등키 포함) 남아 있어야 같은 키로 안전하게 재시도할 수 있습니다.
  // 2) 결제사 취소 API는 트랜잭션 밖에서 호출합니다(외부 호출 동안 행 잠금을 잡지 않음).
  // 3) 결과를 다시 잠금을 걸고 반영합니다.
  async refund(paymentId: string, input: RefundInput): Promise<RefundResult> {
    const { cancellation, payment, isManual } = await this.dataSource.transaction(
      async (manager) => {
        const locked = await this.lock(manager, paymentId);
        if (!CAPTURED_PAYMENT_STATUSES.includes(locked.status)) {
          throw new BadRequestException('결제가 완료된 건만 환불할 수 있습니다.');
        }
        const pending = await manager.count(PaymentCancellation, {
          where: { payment: { id: locked.id }, status: PaymentCancellationStatus.REQUESTED },
        });
        if (pending > 0) {
          throw new BadRequestException(
            '이전 환불 요청의 처리 결과를 확인하고 있습니다. 잠시 후 다시 확인해주세요.',
          );
        }

        const remaining = Number(locked.amount) - Number(locked.refundedAmount);
        const amount = input.amount ?? remaining;
        if (amount <= 0 || amount > remaining) {
          throw new BadRequestException(
            `환불 가능 금액(${remaining.toLocaleString()}원)을 넘을 수 없습니다.`,
          );
        }

        let refundReceiveAccount: PgRefundAccount | null = null;
        let refundAccountMasked: string | null = null;
        if (locked.method === PaymentMethod.VIRTUAL_ACCOUNT) {
          const account = input.refundReceiveAccount ?? this.requestedAccountOf(locked);
          if (!account) {
            throw new BadRequestException(
              '가상계좌 결제는 환불받을 계좌(은행·계좌번호·예금주)가 필요합니다.',
            );
          }
          refundReceiveAccount = {
            bankCode: account.bankCode,
            accountNumber: account.accountNumber,
            holderName: account.holderName,
          };
          refundAccountMasked = describeRefundAccount(
            account.bankCode,
            account.accountNumber,
            account.holderName,
          );
        } else if (locked.method === PaymentMethod.CARD && !locked.providerPaymentKey) {
          throw new BadRequestException('결제 취소에 필요한 결제사 정보가 없습니다.');
        }

        const isManualRefund = locked.method === PaymentMethod.BANK_TRANSFER;
        const row = await manager.save(
          PaymentCancellation,
          manager.create(PaymentCancellation, {
            payment: { id: locked.id } as Payment,
            amount,
            reason: input.reason.slice(0, 200),
            reasonCategory: input.reasonCategory,
            status: PaymentCancellationStatus.REQUESTED,
            idempotencyKey: randomUUID(),
            providerTransactionKey: null,
            failureCode: null,
            failureMessage: null,
            refundReceiveAccount: isManualRefund ? null : refundReceiveAccount,
            refundAccountMasked: isManualRefund
              ? (input.manualRefundAccount ?? null)
              : refundAccountMasked,
            actorEmail: input.actorEmail,
            completedAt: null,
          }),
        );

        // 수동 무통장입금은 PG가 없어 관리자가 직접 이체한 뒤 기록만 하는 것이므로 바로 끝냅니다.
        if (isManualRefund) {
          await this.applyRefundToPayment(manager, locked, row, input, amount, null);
          if (input.manualRefundAccount) {
            locked.refundAccount = input.manualRefundAccount;
            await manager.save(Payment, locked);
          }
        }
        return { cancellation: row, payment: locked, isManual: isManualRefund };
      },
    );

    if (isManual) {
      await this.recordAudit(payment, cancellation, input);
      return { payment: await this.reload(payment.id), status: 'DONE' };
    }

    return this.executeCancellation(payment, cancellation, input);
  }

  // 결과를 모르는(REQUESTED) 환불을 마무리합니다. 대사 크론이 호출합니다.
  async resolvePendingCancellations(): Promise<number> {
    const rows = await this.cancellationRepository
      .createQueryBuilder('cancellation')
      .leftJoinAndSelect('cancellation.payment', 'payment')
      .leftJoinAndSelect('payment.order', 'order')
      .addSelect('cancellation.refundReceiveAccount')
      .where('cancellation.status = :status', { status: PaymentCancellationStatus.REQUESTED })
      .andWhere('cancellation.createdAt < :before', { before: new Date(Date.now() - 60_000) })
      .orderBy('cancellation.createdAt', 'ASC')
      .limit(50)
      .getMany();

    for (const row of rows) {
      try {
        await this.resolvePending(row);
      } catch (error) {
        this.logger.error(`환불 확인 실패 (${row.id}): ${String(error)}`);
      }
    }
    return rows.length;
  }

  private async resolvePending(row: PaymentCancellation): Promise<void> {
    const payment = row.payment;
    if (!payment.providerPaymentKey) {
      return;
    }

    const pg = await this.pgClient.getPayment(payment.providerPaymentKey);
    if (this.coversRequest(pg, payment, row)) {
      // 결제사에는 이미 반영돼 있습니다(요청은 성공했는데 응답만 못 받은 경우).
      await this.completeFromPg(payment.id, row, pg, null);
      return;
    }

    if (Date.now() - row.createdAt.getTime() > PENDING_CANCELLATION_GIVE_UP_MS) {
      await this.markFailed(row, 'TIMEOUT', '결제사 응답을 받지 못해 환불을 완료하지 못했습니다.');
      this.alertService.notifyAdmins(
        '환불 미완료',
        `주문 ${payment.order.orderNumber}의 ${Number(row.amount).toLocaleString()}원 환불이 24시간 동안 확인되지 않았습니다. 나이스페이 가맹점 관리자 화면에서 확인 후 다시 환불해주세요.`,
      );
      return;
    }

    // 같은 요청 ID·같은 내용으로 다시 보냅니다. 이전 요청이 처리됐다면 결제사가 중복으로
    // 거절하고, 그 경우 조회 결과로 판단합니다.
    await this.executeCancellation(payment, row, {
      reason: row.reason,
      reasonCategory: row.reasonCategory,
      actorEmail: row.actorEmail ?? 'system',
    });
  }

  private async executeCancellation(
    payment: Payment,
    row: PaymentCancellation,
    input: RefundInput,
  ): Promise<RefundResult> {
    const remainingBefore = Number(payment.amount) - Number(payment.refundedAmount);
    // 전액(남은 금액 전부) 취소인데 이전 부분취소가 없었다면 금액을 생략해 "전체 취소"로
    // 보냅니다. 부분취소를 지원하지 않는 결제(일부 카드·간편결제)도 전체 취소는 됩니다.
    const isFullCancel =
      Number(row.amount) === remainingBefore && Number(payment.refundedAmount) === 0;

    let pg: PgPayment;
    try {
      pg = await this.pgClient.cancel(
        payment.providerPaymentKey as string,
        {
          reason: row.reason,
          amount: isFullCancel ? undefined : Number(row.amount),
          // 전 품목 면세인데 면세 전용 계약이 아닌 경우, 부분 취소 금액도 면세 금액에서
          // 빠지도록 함께 보냅니다(전체 취소는 결제사가 알아서 처리).
          taxFreeAmount:
            !isFullCancel && this.configService.get<boolean>('payment.sendTaxFreeAmount')
              ? Number(row.amount)
              : undefined,
          refundAccount: row.refundReceiveAccount
            ? this.toRefundAccount(row.refundReceiveAccount)
            : undefined,
        },
        row.idempotencyKey,
      );
    } catch (error) {
      if (error instanceof PgApiError && ALREADY_CANCELED_CODES.includes(error.code)) {
        pg = await this.pgClient.getPayment(payment.providerPaymentKey as string);
        if (!this.coversRequest(pg, payment, row)) {
          await this.markFailed(row, error.code, error.message);
          throw new BadRequestException(`환불에 실패했습니다: ${error.message}`);
        }
      } else if (error instanceof PgApiError) {
        await this.markFailed(row, error.code, error.message);
        throw new BadRequestException(`환불에 실패했습니다: ${error.message}`);
      } else if (error instanceof PgUnknownResultError) {
        this.logger.warn(`환불 결과 확인 필요 (cancellation ${row.id})`);
        return { payment: await this.reload(payment.id), status: 'PENDING' };
      } else {
        throw error;
      }
    }

    await this.completeFromPg(payment.id, row, pg, input);
    await this.recordAudit(payment, row, input);
    return { payment: await this.reload(payment.id), status: 'DONE' };
  }

  // 결제사 쪽 환불 누계가 이 요청까지 포함하는지 봅니다.
  private coversRequest(pg: PgPayment, payment: Payment, row: PaymentCancellation): boolean {
    const pgRefunded = Number(pg.totalAmount) - Number(pg.balanceAmount);
    return pgRefunded >= Number(payment.refundedAmount) + Number(row.amount);
  }

  // DB에는 JSON으로 저장돼 있어 예전 형식(bank 필드)도 받아줍니다.
  private toRefundAccount(stored: unknown): PgRefundAccount {
    const value = stored as Partial<PgRefundAccount> & { bank?: string };
    return {
      bankCode: value.bankCode ?? value.bank ?? '',
      accountNumber: value.accountNumber ?? '',
      holderName: value.holderName ?? '',
    };
  }

  private async completeFromPg(
    paymentId: string,
    row: PaymentCancellation,
    pg: PgPayment,
    input: RefundInput | null,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const locked = await this.lock(manager, paymentId);
      const fresh = await manager.findOne(PaymentCancellation, { where: { id: row.id } });
      if (!fresh || fresh.status !== PaymentCancellationStatus.REQUESTED) {
        return;
      }
      const knownKeys = new Set(
        (
          await manager.find(PaymentCancellation, {
            where: { payment: { id: paymentId }, status: PaymentCancellationStatus.DONE },
          })
        )
          .map((item) => item.providerTransactionKey)
          .filter(Boolean),
      );
      // 취소 응답에 방금 취소의 거래 번호가 있으면 그것으로, 없으면(조회 결과) 금액이 같은
      // 아직 기록 안 된 취소 내역으로 찾습니다.
      const unknownCancels = pg.cancels.filter((cancel) => !knownKeys.has(cancel.transactionId));
      const matched =
        unknownCancels.find((cancel) => cancel.transactionId === pg.lastCancelTransactionId) ??
        [...unknownCancels]
          .reverse()
          .find((cancel) => Number(cancel.amount) === Number(fresh.amount));
      const transactionId =
        matched?.transactionId ??
        (pg.lastCancelTransactionId && !knownKeys.has(pg.lastCancelTransactionId)
          ? pg.lastCancelTransactionId
          : null);

      const pgRefunded = Number(pg.totalAmount) - Number(pg.balanceAmount);
      await this.applyRefundToPayment(
        manager,
        locked,
        fresh,
        input ?? {
          reason: fresh.reason,
          reasonCategory: fresh.reasonCategory,
          actorEmail: 'system',
        },
        Number(fresh.amount),
        transactionId,
        pgRefunded,
        matched?.canceledAt ?? null,
      );
      locked.providerStatus = pg.status;
      await manager.save(Payment, locked);
    });
  }

  private async applyRefundToPayment(
    manager: EntityManager,
    payment: Payment,
    row: PaymentCancellation,
    input: RefundInput,
    amount: number,
    transactionKey: string | null,
    authoritativeRefunded?: number,
    canceledAt?: Date | null,
  ): Promise<void> {
    row.status = PaymentCancellationStatus.DONE;
    row.providerTransactionKey = transactionKey;
    row.completedAt = canceledAt ?? new Date();
    row.refundReceiveAccount = null;
    await manager.save(PaymentCancellation, row);

    const refunded = authoritativeRefunded ?? Number(payment.refundedAmount) + amount;
    payment.refundedAmount = refunded;
    payment.refundedAt = new Date();
    payment.refundReason = input.reason;
    payment.refundReasonCategory = input.reasonCategory;
    payment.status =
      refunded >= Number(payment.amount)
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;
    // 승인(환불 완료)됐으니 고객의 환불 요청과 받아둔 계좌는 더 이상 보관하지 않습니다.
    payment.refundRequestedAt = null;
    payment.refundRequestReason = null;
    payment.refundRequestReasonCategory = null;
    payment.refundRequestBankCode = null;
    payment.refundRequestAccountNumber = null;
    payment.refundRequestAccountHolder = null;
    await manager.save(Payment, payment);
  }

  private async markFailed(row: PaymentCancellation, code: string, message: string): Promise<void> {
    await this.cancellationRepository.update(row.id, {
      status: PaymentCancellationStatus.FAILED,
      failureCode: code.slice(0, 60),
      failureMessage: message.slice(0, 300),
      refundReceiveAccount: null,
      completedAt: new Date(),
    });
  }

  // 돈이 들어오기 전(가상계좌 입금 전) 주문이 취소될 때, 발급된 가상계좌를 무효로 만들어
  // 고객이 뒤늦게 입금하지 못하게 합니다. 카드는 승인 전이면 결제사 쪽에 취소할 것이 없습니다.
  // 반환값: 'DONE'(무효 처리 완료 또는 할 것 없음) / 'PENDING'(결과 불명 — 크론이 재시도)
  async voidPendingPayment(payment: Payment, reason: string): Promise<'DONE' | 'PENDING'> {
    if (
      payment.method !== PaymentMethod.VIRTUAL_ACCOUNT ||
      !payment.providerPaymentKey ||
      payment.providerStatus !== 'WAITING_FOR_DEPOSIT'
    ) {
      return 'DONE';
    }
    try {
      const pg = await this.pgClient.cancel(
        payment.providerPaymentKey,
        { reason },
        `void-${payment.id}`,
      );
      await this.paymentRepository.update(payment.id, { providerStatus: pg.status });
      return 'DONE';
    } catch (error) {
      if (error instanceof PgApiError && ALREADY_CANCELED_CODES.includes(error.code)) {
        // 같은 요청 ID로 이미 보낸 적이 있습니다. 실제 상태를 조회해 맞춥니다.
        const pg = await this.pgClient.getPayment(payment.providerPaymentKey);
        await this.paymentRepository.update(payment.id, { providerStatus: pg.status });
        return pg.status === 'WAITING_FOR_DEPOSIT' ? 'PENDING' : 'DONE';
      }
      if (error instanceof PgUnknownResultError) {
        return 'PENDING';
      }
      throw error instanceof PgApiError
        ? new BadRequestException(`가상계좌 발급 취소에 실패했습니다: ${error.message}`)
        : error;
    }
  }

  // 주문 취소 뒤에도 결제사 쪽 가상계좌가 아직 입금대기로 남은 건(무효 처리 결과 불명)을 다시
  // 무효로 만듭니다. 대사 크론이 호출합니다.
  async retryPendingVoids(): Promise<void> {
    const payments = await this.paymentRepository.find({
      where: {
        status: PaymentStatus.CANCELED,
        method: PaymentMethod.VIRTUAL_ACCOUNT,
        providerStatus: 'WAITING_FOR_DEPOSIT',
        updatedAt: LessThan(new Date(Date.now() - 60_000)),
      },
      take: 50,
    });
    for (const payment of payments) {
      try {
        await this.voidPendingPayment(payment, '주문 취소로 인한 가상계좌 발급 취소');
      } catch (error) {
        this.logger.error(`가상계좌 무효 처리 실패 (${payment.id}): ${String(error)}`);
      }
    }
  }

  private requestedAccountOf(payment: Payment): RefundAccountInput | null {
    if (
      payment.refundRequestBankCode &&
      payment.refundRequestAccountNumber &&
      payment.refundRequestAccountHolder
    ) {
      return {
        bankCode: payment.refundRequestBankCode,
        accountNumber: payment.refundRequestAccountNumber,
        holderName: payment.refundRequestAccountHolder,
      };
    }
    return null;
  }

  private async recordAudit(
    payment: Payment,
    row: PaymentCancellation,
    input: RefundInput,
  ): Promise<void> {
    await this.auditLogService.record('payment.refund', input.actorEmail, payment.id, {
      reason: input.reason,
      reasonCategory: input.reasonCategory,
      amount: Number(row.amount),
      refundAccount: row.refundAccountMasked,
    });
  }

  private async lock(manager: EntityManager, paymentId: string): Promise<Payment> {
    const payment = await manager
      .createQueryBuilder(Payment, 'payment')
      .leftJoinAndSelect('payment.order', 'order')
      .setLock('pessimistic_write')
      .where('payment.id = :id', { id: paymentId })
      .getOne();
    if (!payment) {
      throw new BadRequestException('결제 정보를 찾을 수 없습니다.');
    }
    return payment;
  }

  private async reload(paymentId: string): Promise<Payment> {
    return this.paymentRepository.findOneOrFail({
      where: { id: paymentId },
      relations: { cancellations: true },
    });
  }
}
