import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { PaymentStateService } from './payment-state.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { PaymentCancellationStatus } from '../domain/payment-cancellation.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { PgPayment } from '../infrastructure/pg/pg-payment.types';
import { NicepayTransaction } from '../infrastructure/nicepay/nicepay.types';
import { toPgPayment } from '../infrastructure/nicepay/nicepay.client';

describe('PaymentStateService.apply', () => {
  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      method: PaymentMethod.CARD,
      status: PaymentStatus.PENDING,
      amount: 10000,
      refundedAmount: 0,
      providerOrderId: 'pg-order-1',
      providerPaymentKey: null,
      providerStatus: null,
      refundReason: null,
      order: { id: 'order-1', status: OrderStatus.PENDING_PAYMENT },
      ...overrides,
    }) as unknown as Payment;

  // 나이스페이 원본 거래 객체를 만들어 공통 결제 객체로 바꿉니다(매핑까지 함께 검증).
  const buildTx = (overrides: Partial<NicepayTransaction> = {}): PgPayment =>
    toPgPayment({
      resultCode: '0000',
      resultMsg: '정상 처리되었습니다.',
      tid: 'pk-1',
      orderId: 'pg-order-1',
      status: 'paid',
      payMethod: 'card',
      amount: 10000,
      balanceAmt: 10000,
      paidAt: '2026-11-27T10:00:00.000+0900',
      cancels: null,
      ...overrides,
    });

  let locked: Payment;
  let existingCancellations: unknown[];
  let manager: {
    createQueryBuilder: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
  };
  let orderService: jest.Mocked<
    Pick<OrderService, 'markPaidWithinTransaction' | 'setPaymentDueAt'>
  >;
  let service: PaymentStateService;
  let validHours: number;

  beforeEach(() => {
    locked = buildPayment();
    existingCancellations = [];
    manager = {
      createQueryBuilder: jest.fn().mockImplementation(() => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockImplementation(() => Promise.resolve(locked)),
      })),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      find: jest.fn().mockImplementation(() => Promise.resolve(existingCancellations)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    };
    const dataSource = { transaction: jest.fn().mockImplementation((cb) => cb(manager)) };
    orderService = {
      markPaidWithinTransaction: jest.fn().mockResolvedValue(undefined),
      setPaymentDueAt: jest.fn().mockResolvedValue(undefined),
    };
    // 결제사 기한이 그대로 쓰이는 경우를 보려고 기본은 넉넉하게 둡니다.
    validHours = 24 * 30;
    service = new PaymentStateService(
      dataSource as unknown as DataSource,
      orderService as unknown as OrderService,
      {
        get: jest
          .fn()
          .mockImplementation((key: string) =>
            key === 'payment.virtualAccountValidHours' ? validHours : undefined,
          ),
      } as unknown as ConfigService,
    );
  });

  it('다른 주문의 결제 결과(orderId 불일치)는 반영하지 않는다', async () => {
    await expect(service.apply('payment-1', buildTx({ orderId: 'other' }))).rejects.toThrow(
      BadRequestException,
    );
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('금액이 주문 금액과 다르면 반영하지 않는다', async () => {
    await expect(service.apply('payment-1', buildTx({ amount: 100 }))).rejects.toThrow(
      '결제 금액이 주문 금액과 일치하지 않습니다.',
    );
  });

  it('DONE이면 같은 트랜잭션에서 주문을 결제완료로 바꾸고 결제를 CONFIRMED로 만든다', async () => {
    const { payment, outcome } = await service.apply('payment-1', buildTx());

    expect(outcome).toBe('PAID');
    expect(orderService.markPaidWithinTransaction).toHaveBeenCalledWith(
      manager,
      'order-1',
      'system',
    );
    expect(payment.status).toBe(PaymentStatus.CONFIRMED);
    expect(payment.providerPaymentKey).toBe('pk-1');
  });

  it('같은 DONE을 두 번 받아도(웹훅 재전송) 두 번째는 아무것도 바꾸지 않는다', async () => {
    locked = buildPayment({ status: PaymentStatus.CONFIRMED });

    const { outcome } = await service.apply('payment-1', buildTx());

    expect(outcome).toBe('NOOP');
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('주문이 이미 취소된 뒤 승인된 경우 결제는 받은 것으로 기록하고 CAPTURED_AFTER_CANCEL을 알린다', async () => {
    locked = buildPayment({ order: { id: 'order-1', status: OrderStatus.CANCELED } as never });

    const { payment, outcome } = await service.apply('payment-1', buildTx());

    expect(outcome).toBe('CAPTURED_AFTER_CANCEL');
    expect(payment.status).toBe(PaymentStatus.CONFIRMED);
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('가상계좌 발급(WAITING_FOR_DEPOSIT)이면 계좌를 저장하고 주문 기한을 입금기한(KST)+유예로 잡는다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    const { payment, outcome } = await service.apply(
      'payment-1',
      buildTx({
        status: 'ready',
        payMethod: 'vbank',
        vbank: {
          vbankNumber: '123456789',
          vbankCode: '020',
          vbankName: '우리은행',
          vbankHolder: 'Gumato',
          vbankExpDate: '2026-11-28T23:59:59.000+0900',
        },
      }),
    );

    expect(outcome).toBe('VIRTUAL_ACCOUNT_ISSUED');
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.virtualAccountNumber).toBe('123456789');
    expect(payment.providerStatus).toBe('WAITING_FOR_DEPOSIT');
    expect(payment.virtualAccountDueAt?.toISOString()).toBe('2026-11-28T14:59:59.000Z');
    expect(orderService.setPaymentDueAt).toHaveBeenCalledWith(
      'order-1',
      new Date(Date.parse('2026-11-28T14:59:59.000Z') + 10 * 60 * 1000),
      manager,
    );
  });

  it('결제사가 요청보다 긴 기한(D+7)으로 발급해도 우리 기한(발급 + 유효시간)으로 줄인다', async () => {
    validHours = 24;
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });
    const before = Date.now();

    const { payment } = await service.apply(
      'payment-1',
      buildTx({
        status: 'ready',
        payMethod: 'vbank',
        vbank: {
          vbankNumber: '123456789',
          vbankCode: '004',
          vbankName: '국민은행',
          vbankHolder: 'Gumato',
          vbankExpDate: new Date(before + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      }),
    );

    const due = payment.virtualAccountDueAt?.getTime() ?? 0;
    expect(due).toBeGreaterThanOrEqual(before + 24 * 60 * 60 * 1000);
    expect(due).toBeLessThan(before + 25 * 60 * 60 * 1000);
  });

  it('입금 확인 후 다시 입금대기가 되면(은행 측 입금 취소) DEPOSIT_REVERSED로 알린다', async () => {
    locked = buildPayment({
      method: PaymentMethod.VIRTUAL_ACCOUNT,
      status: PaymentStatus.CONFIRMED,
    });

    const { outcome } = await service.apply(
      'payment-1',
      buildTx({
        status: 'ready',
        vbank: {
          vbankNumber: '1',
          vbankCode: '020',
          vbankName: '우리은행',
          vbankHolder: 'a',
          vbankExpDate: '0',
        },
      }),
    );

    expect(outcome).toBe('DEPOSIT_REVERSED');
  });

  it('결제사 쪽 부분취소를 반영할 때, 결과를 몰랐던 우리 요청(REQUESTED)과 금액이 같으면 그 요청을 완료로 처리한다', async () => {
    locked = buildPayment({ status: PaymentStatus.CONFIRMED, providerPaymentKey: 'pk-1' });
    const pending = {
      id: 'c-1',
      amount: 3000,
      status: PaymentCancellationStatus.REQUESTED,
      providerTransactionKey: null,
    };
    existingCancellations = [pending];

    const { payment, outcome } = await service.apply(
      'payment-1',
      buildTx({
        status: 'partialCancelled',
        balanceAmt: 7000,
        cancels: [
          {
            amount: 3000,
            reason: '일부 품절',
            cancelledAt: '2026-11-27T11:00:00.000+0900',
            tid: 'tx-1',
          },
        ],
      }),
    );

    expect(outcome).toBe('REFUND_SYNCED');
    expect(pending.status).toBe(PaymentCancellationStatus.DONE);
    expect(pending.providerTransactionKey).toBe('tx-1');
    expect(payment.refundedAmount).toBe(3000);
    expect(payment.status).toBe(PaymentStatus.PARTIALLY_REFUNDED);
  });

  it('결제사 관리자 화면에서 직접 전액 취소한 건은 외부 취소 내역을 새로 만들고 REFUNDED로 맞춘다', async () => {
    locked = buildPayment({ status: PaymentStatus.CONFIRMED, providerPaymentKey: 'pk-1' });

    const { payment } = await service.apply(
      'payment-1',
      buildTx({
        status: 'cancelled',
        balanceAmt: 0,
        cancels: [
          {
            amount: 10000,
            reason: '관리자 취소',
            cancelledAt: '2026-11-27T11:00:00.000+0900',
            tid: 'tx-9',
          },
        ],
      }),
    );

    expect(manager.save).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ providerTransactionKey: 'tx-9', actorEmail: 'nicepay' }),
    );
    expect(payment.status).toBe(PaymentStatus.REFUNDED);
  });

  it('부분취소를 여러 번 해서 잔액이 0이 되면, 결제사 상태가 PARTIAL_CANCELED로 남아도 REFUNDED로 본다(샌드박스 실측)', async () => {
    locked = buildPayment({
      status: PaymentStatus.PARTIALLY_REFUNDED,
      refundedAmount: 5000,
      providerPaymentKey: 'pk-1',
    });

    const { payment } = await service.apply(
      'payment-1',
      buildTx({
        status: 'partialCancelled',
        balanceAmt: 0,
        cancels: [
          {
            amount: 5000,
            reason: '부분',
            cancelledAt: '2026-11-27T11:00:00.000+0900',
            tid: 'tx-1',
          },
          {
            amount: 5000,
            reason: '나머지',
            cancelledAt: '2026-11-27T11:05:00.000+0900',
            tid: 'tx-2',
          },
        ],
      }),
    );

    expect(payment.status).toBe(PaymentStatus.REFUNDED);
    expect(payment.refundedAmount).toBe(10000);
  });

  it('입금 전 결제가 결제사에서 취소되면 결제를 CANCELED로 만든다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    const { payment, outcome } = await service.apply(
      'payment-1',
      buildTx({ status: 'cancelled', balanceAmt: 0 }),
    );

    expect(outcome).toBe('VOIDED');
    expect(payment.status).toBe(PaymentStatus.CANCELED);
  });

  it('승인 전/실패 상태(failed 등)는 주문을 건드리지 않는다(고객이 새 시도로 재결제)', async () => {
    const { outcome } = await service.apply('payment-1', buildTx({ status: 'failed' }));

    expect(outcome).toBe('NOOP');
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });
});
