import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { PaymentRefundService } from './payment-refund.service';
import { PaymentAlertService } from './payment-alert.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import {
  PaymentCancellation,
  PaymentCancellationStatus,
} from '../domain/payment-cancellation.entity';
import {
  TossApiError,
  TossPaymentsClient,
  TossUnknownResultError,
} from '../infrastructure/toss/toss-payments.client';
import { TossPayment } from '../infrastructure/toss/toss-payment.types';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

describe('PaymentRefundService.refund', () => {
  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      method: PaymentMethod.CARD,
      status: PaymentStatus.CONFIRMED,
      amount: 10000,
      refundedAmount: 0,
      providerPaymentKey: 'pk-1',
      providerOrderId: 'toss-order-1',
      order: { id: 'order-1', orderNumber: 'G1' },
      ...overrides,
    }) as unknown as Payment;

  const tossAfterCancel = (refunded: number, cancelAmount: number): TossPayment => ({
    paymentKey: 'pk-1',
    orderId: 'toss-order-1',
    status: refunded >= 10000 ? 'CANCELED' : 'PARTIAL_CANCELED',
    method: '카드',
    totalAmount: 10000,
    balanceAmount: 10000 - refunded,
    approvedAt: null,
    cancels: [
      {
        cancelAmount,
        cancelReason: 'r',
        canceledAt: '2026-11-27T11:00:00+09:00',
        transactionKey: 'tx-1',
        cancelStatus: 'DONE',
      },
    ],
  });

  let locked: Payment;
  let savedRows: PaymentCancellation[];
  let pendingCount: number;
  let manager: Record<string, jest.Mock>;
  let tossClient: jest.Mocked<Pick<TossPaymentsClient, 'cancel' | 'getPayment'>>;
  let cancellationRepository: { update: jest.Mock };
  let paymentRepository: { findOneOrFail: jest.Mock; update: jest.Mock };
  let service: PaymentRefundService;
  let config: Record<string, unknown>;

  const input = {
    reason: '단순 변심',
    reasonCategory: CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
    actorEmail: 'admin@example.com',
  };

  beforeEach(() => {
    config = {};
    locked = buildPayment();
    savedRows = [];
    pendingCount = 0;
    manager = {
      createQueryBuilder: jest.fn().mockImplementation(() => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockImplementation(() => Promise.resolve(locked)),
      })),
      count: jest.fn().mockImplementation(() => Promise.resolve(pendingCount)),
      create: jest.fn().mockImplementation((_entity, value) => ({ ...value })),
      save: jest.fn().mockImplementation((entity, value) => {
        if (entity === PaymentCancellation && !value.id) {
          const row = { ...value, id: `c-${savedRows.length + 1}`, createdAt: new Date() };
          savedRows.push(row);
          return Promise.resolve(row);
        }
        return Promise.resolve(value);
      }),
      findOne: jest
        .fn()
        .mockImplementation((_entity, { where }) =>
          Promise.resolve(savedRows.find((row) => row.id === where.id) ?? null),
        ),
      find: jest.fn().mockResolvedValue([]),
    };
    const dataSource = { transaction: jest.fn().mockImplementation((cb) => cb(manager)) };
    tossClient = { cancel: jest.fn(), getPayment: jest.fn() };
    cancellationRepository = { update: jest.fn().mockResolvedValue(undefined) };
    paymentRepository = {
      findOneOrFail: jest.fn().mockImplementation(() => Promise.resolve(locked)),
      update: jest.fn().mockResolvedValue(undefined),
    };
    service = new PaymentRefundService(
      dataSource as unknown as DataSource,
      paymentRepository as unknown as Repository<Payment>,
      cancellationRepository as unknown as Repository<PaymentCancellation>,
      tossClient as unknown as TossPaymentsClient,
      { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditLogService,
      { notifyAdmins: jest.fn() } as unknown as PaymentAlertService,
      {
        get: jest.fn().mockImplementation((key: string) => config[key]),
      } as unknown as ConfigService,
    );
  });

  it('남은 금액 전액이면 cancelAmount 없이(전체 취소) 멱등키와 함께 토스 취소를 호출하고 REFUNDED로 만든다', async () => {
    tossClient.cancel.mockResolvedValue(tossAfterCancel(10000, 10000));

    const result = await service.refund('payment-1', input);

    expect(result.status).toBe('DONE');
    expect(tossClient.cancel).toHaveBeenCalledWith(
      'pk-1',
      expect.objectContaining({ cancelReason: '단순 변심', cancelAmount: undefined }),
      savedRows[0].idempotencyKey,
    );
    expect(savedRows[0].status).toBe(PaymentCancellationStatus.DONE);
    expect(savedRows[0].providerTransactionKey).toBe('tx-1');
    expect(locked.status).toBe(PaymentStatus.REFUNDED);
    expect(locked.refundedAmount).toBe(10000);
  });

  it('일부 금액이면 cancelAmount를 보내고 PARTIALLY_REFUNDED로 만든다', async () => {
    tossClient.cancel.mockResolvedValue(tossAfterCancel(3000, 3000));

    await service.refund('payment-1', { ...input, amount: 3000 });

    expect(tossClient.cancel).toHaveBeenCalledWith(
      'pk-1',
      expect.objectContaining({ cancelAmount: 3000 }),
      expect.any(String),
    );
    expect(locked.status).toBe(PaymentStatus.PARTIALLY_REFUNDED);
    expect(locked.refundedAmount).toBe(3000);
  });

  it('면세 금액 전송 설정이면 부분 환불에 같은 금액을 taxFreeAmount로 보낸다(복합 과세 상점의 전 품목 면세)', async () => {
    config['payment.sendTaxFreeAmount'] = true;
    tossClient.cancel.mockResolvedValue(tossAfterCancel(3000, 3000));

    await service.refund('payment-1', { ...input, amount: 3000 });

    expect(tossClient.cancel).toHaveBeenCalledWith(
      'pk-1',
      expect.objectContaining({ cancelAmount: 3000, taxFreeAmount: 3000 }),
      expect.any(String),
    );
  });

  it('환불 가능 금액을 넘으면 토스를 호출하지 않고 거부한다', async () => {
    locked = buildPayment({ refundedAmount: 8000, status: PaymentStatus.PARTIALLY_REFUNDED });

    await expect(service.refund('payment-1', { ...input, amount: 3000 })).rejects.toThrow(
      '환불 가능 금액(2,000원)',
    );
    expect(tossClient.cancel).not.toHaveBeenCalled();
  });

  it('결과를 모르는 이전 환불 요청이 있으면 중복 환불을 막는다', async () => {
    pendingCount = 1;

    await expect(service.refund('payment-1', input)).rejects.toThrow(BadRequestException);
    expect(tossClient.cancel).not.toHaveBeenCalled();
  });

  it('가상계좌는 환불계좌 없이 환불할 수 없다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    await expect(service.refund('payment-1', input)).rejects.toThrow('환불받을 계좌');
    expect(tossClient.cancel).not.toHaveBeenCalled();
  });

  it('가상계좌 환불계좌를 refundReceiveAccount로 넘기고, 완료 후 원문 계좌는 지우고 마스킹 값만 남긴다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });
    tossClient.cancel.mockResolvedValue(tossAfterCancel(10000, 10000));

    await service.refund('payment-1', {
      ...input,
      refundReceiveAccount: {
        bankCode: '20',
        accountNumber: '1002123456789',
        holderName: '홍길동',
      },
    });

    expect(tossClient.cancel).toHaveBeenCalledWith(
      'pk-1',
      expect.objectContaining({
        refundReceiveAccount: { bank: '20', accountNumber: '1002123456789', holderName: '홍길동' },
      }),
      expect.any(String),
    );
    expect(savedRows[0].refundReceiveAccount).toBeNull();
    expect(savedRows[0].refundAccountMasked).toBe('우리은행 *********6789 (홍길동)');
  });

  it('토스가 거절하면 요청을 FAILED로 남기고 결제 상태는 그대로 둔다', async () => {
    tossClient.cancel.mockRejectedValue(
      new TossApiError(
        'INVALID_REFUND_ACCOUNT_INFO',
        '환불 계좌번호와 예금주명이 일치하지 않습니다.',
        400,
      ),
    );

    await expect(service.refund('payment-1', input)).rejects.toThrow('환불에 실패했습니다');
    expect(cancellationRepository.update).toHaveBeenCalledWith(
      savedRows[0].id,
      expect.objectContaining({
        status: PaymentCancellationStatus.FAILED,
        failureCode: 'INVALID_REFUND_ACCOUNT_INFO',
        refundReceiveAccount: null,
      }),
    );
    expect(locked.status).toBe(PaymentStatus.CONFIRMED);
  });

  it('토스 응답이 없으면(타임아웃) 실패로 단정하지 않고 REQUESTED로 남겨 PENDING을 돌려준다', async () => {
    tossClient.cancel.mockRejectedValue(new TossUnknownResultError('timeout'));

    const result = await service.refund('payment-1', input);

    expect(result.status).toBe('PENDING');
    expect(savedRows[0].status).toBe(PaymentCancellationStatus.REQUESTED);
    expect(locked.status).toBe(PaymentStatus.CONFIRMED);
  });

  it('이미 취소된 결제라는 응답이면 조회로 확인해 완료 처리한다', async () => {
    tossClient.cancel.mockRejectedValue(
      new TossApiError('ALREADY_CANCELED_PAYMENT', '이미 취소', 400),
    );
    tossClient.getPayment.mockResolvedValue(tossAfterCancel(10000, 10000));

    const result = await service.refund('payment-1', input);

    expect(result.status).toBe('DONE');
    expect(locked.status).toBe(PaymentStatus.REFUNDED);
  });

  it('수동 무통장입금은 토스를 호출하지 않고 관리자가 입력한 계좌로 바로 완료 기록한다', async () => {
    locked = buildPayment({ method: PaymentMethod.BANK_TRANSFER, providerPaymentKey: null });

    const result = await service.refund('payment-1', {
      ...input,
      manualRefundAccount: '국민 123-45 홍길동',
    });

    expect(result.status).toBe('DONE');
    expect(tossClient.cancel).not.toHaveBeenCalled();
    expect(locked.status).toBe(PaymentStatus.REFUNDED);
    expect(locked.refundAccount).toBe('국민 123-45 홍길동');
  });

  it('결제 완료 전 건은 환불할 수 없다', async () => {
    locked = buildPayment({ status: PaymentStatus.PENDING });

    await expect(service.refund('payment-1', input)).rejects.toThrow(
      '결제가 완료된 건만 환불할 수 있습니다.',
    );
  });
});

describe('PaymentRefundService.voidPendingPayment', () => {
  const build = (overrides: Partial<Payment>) =>
    ({
      id: 'payment-1',
      method: PaymentMethod.VIRTUAL_ACCOUNT,
      status: PaymentStatus.PENDING,
      providerPaymentKey: 'pk-1',
      providerStatus: 'WAITING_FOR_DEPOSIT',
      ...overrides,
    }) as unknown as Payment;

  let tossClient: { cancel: jest.Mock };
  let paymentRepository: { update: jest.Mock };
  let service: PaymentRefundService;

  beforeEach(() => {
    tossClient = { cancel: jest.fn() };
    paymentRepository = { update: jest.fn().mockResolvedValue(undefined) };
    service = new PaymentRefundService(
      {} as DataSource,
      paymentRepository as unknown as Repository<Payment>,
      {} as Repository<PaymentCancellation>,
      tossClient as unknown as TossPaymentsClient,
      {} as AuditLogService,
      {} as PaymentAlertService,
      { get: jest.fn() } as unknown as ConfigService,
    );
  });

  it('발급된 가상계좌를 금액 없이(전액) 취소해 뒤늦은 입금을 막는다', async () => {
    tossClient.cancel.mockResolvedValue({ status: 'CANCELED' });

    await expect(service.voidPendingPayment(build({}), '고객 취소')).resolves.toBe('DONE');
    expect(tossClient.cancel).toHaveBeenCalledWith(
      'pk-1',
      { cancelReason: '고객 취소' },
      'void-payment-1',
    );
    expect(paymentRepository.update).toHaveBeenCalledWith('payment-1', {
      providerStatus: 'CANCELED',
    });
  });

  it('가상계좌가 발급되지 않은 결제(카드 승인 전 등)는 토스를 호출하지 않는다', async () => {
    await expect(
      service.voidPendingPayment(
        build({ method: PaymentMethod.CARD, providerStatus: null }),
        '취소',
      ),
    ).resolves.toBe('DONE');
    expect(tossClient.cancel).not.toHaveBeenCalled();
  });

  it('응답이 없으면 PENDING을 돌려준다(크론이 재시도)', async () => {
    tossClient.cancel.mockRejectedValue(new TossUnknownResultError('timeout'));

    await expect(service.voidPendingPayment(build({}), '취소')).resolves.toBe('PENDING');
  });
});
