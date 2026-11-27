import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PaymentStateService } from './payment-state.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { PaymentCancellationStatus } from '../domain/payment-cancellation.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { TossPayment } from '../infrastructure/toss/toss-payment.types';

describe('PaymentStateService.apply', () => {
  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      method: PaymentMethod.CARD,
      status: PaymentStatus.PENDING,
      amount: 10000,
      refundedAmount: 0,
      providerOrderId: 'toss-order-1',
      providerPaymentKey: null,
      providerStatus: null,
      refundReason: null,
      order: { id: 'order-1', status: OrderStatus.PENDING_PAYMENT },
      ...overrides,
    }) as unknown as Payment;

  const buildToss = (overrides: Partial<TossPayment> = {}): TossPayment => ({
    paymentKey: 'pk-1',
    orderId: 'toss-order-1',
    status: 'DONE',
    method: '카드',
    totalAmount: 10000,
    balanceAmount: 10000,
    approvedAt: '2026-11-27T10:00:00+09:00',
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
    service = new PaymentStateService(
      dataSource as unknown as DataSource,
      orderService as unknown as OrderService,
    );
  });

  it('다른 주문의 결제 결과(orderId 불일치)는 반영하지 않는다', async () => {
    await expect(service.apply('payment-1', buildToss({ orderId: 'other' }))).rejects.toThrow(
      BadRequestException,
    );
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('금액이 주문 금액과 다르면 반영하지 않는다', async () => {
    await expect(service.apply('payment-1', buildToss({ totalAmount: 100 }))).rejects.toThrow(
      '결제 금액이 주문 금액과 일치하지 않습니다.',
    );
  });

  it('DONE이면 같은 트랜잭션에서 주문을 결제완료로 바꾸고 결제를 CONFIRMED로 만든다', async () => {
    const { payment, outcome } = await service.apply('payment-1', buildToss());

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

    const { outcome } = await service.apply('payment-1', buildToss());

    expect(outcome).toBe('NOOP');
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('주문이 이미 취소된 뒤 승인된 경우 결제는 받은 것으로 기록하고 CAPTURED_AFTER_CANCEL을 알린다', async () => {
    locked = buildPayment({ order: { id: 'order-1', status: OrderStatus.CANCELED } as never });

    const { payment, outcome } = await service.apply('payment-1', buildToss());

    expect(outcome).toBe('CAPTURED_AFTER_CANCEL');
    expect(payment.status).toBe(PaymentStatus.CONFIRMED);
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  it('가상계좌 발급(WAITING_FOR_DEPOSIT)이면 계좌·secret을 저장하고 주문 기한을 입금기한(KST)+유예로 잡는다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    const { payment, outcome } = await service.apply(
      'payment-1',
      buildToss({
        status: 'WAITING_FOR_DEPOSIT',
        secret: 'va-secret',
        virtualAccount: {
          accountNumber: '123456789',
          bankCode: '20',
          customerName: '홍길동',
          dueDate: '2026-11-28T23:59:59',
        },
      }),
    );

    expect(outcome).toBe('VIRTUAL_ACCOUNT_ISSUED');
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.virtualAccountNumber).toBe('123456789');
    expect(payment.providerSecret).toBe('va-secret');
    expect(payment.virtualAccountDueAt?.toISOString()).toBe('2026-11-28T14:59:59.000Z');
    expect(orderService.setPaymentDueAt).toHaveBeenCalledWith(
      'order-1',
      new Date(Date.parse('2026-11-28T14:59:59.000Z') + 10 * 60 * 1000),
      manager,
    );
  });

  it('입금 확인 후 다시 입금대기가 되면(은행 측 입금 취소) DEPOSIT_REVERSED로 알린다', async () => {
    locked = buildPayment({
      method: PaymentMethod.VIRTUAL_ACCOUNT,
      status: PaymentStatus.CONFIRMED,
    });

    const { outcome } = await service.apply(
      'payment-1',
      buildToss({
        status: 'WAITING_FOR_DEPOSIT',
        virtualAccount: { accountNumber: '1', bankCode: '20', customerName: 'a', dueDate: '' },
      }),
    );

    expect(outcome).toBe('DEPOSIT_REVERSED');
  });

  it('토스 쪽 부분취소를 반영할 때, 결과를 몰랐던 우리 요청(REQUESTED)과 금액이 같으면 그 요청을 완료로 처리한다', async () => {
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
      buildToss({
        status: 'PARTIAL_CANCELED',
        balanceAmount: 7000,
        cancels: [
          {
            cancelAmount: 3000,
            cancelReason: '일부 품절',
            canceledAt: '2026-11-27T11:00:00+09:00',
            transactionKey: 'tx-1',
            cancelStatus: 'DONE',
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

  it('토스 관리자 화면에서 직접 전액 취소한 건은 외부 취소 내역을 새로 만들고 REFUNDED로 맞춘다', async () => {
    locked = buildPayment({ status: PaymentStatus.CONFIRMED, providerPaymentKey: 'pk-1' });

    const { payment } = await service.apply(
      'payment-1',
      buildToss({
        status: 'CANCELED',
        balanceAmount: 0,
        cancels: [
          {
            cancelAmount: 10000,
            cancelReason: '관리자 취소',
            canceledAt: '2026-11-27T11:00:00+09:00',
            transactionKey: 'tx-9',
            cancelStatus: 'DONE',
          },
        ],
      }),
    );

    expect(manager.save).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ providerTransactionKey: 'tx-9', actorEmail: 'tosspayments' }),
    );
    expect(payment.status).toBe(PaymentStatus.REFUNDED);
  });

  it('부분취소를 여러 번 해서 잔액이 0이 되면, 토스 상태가 PARTIAL_CANCELED로 남아도 REFUNDED로 본다(샌드박스 실측)', async () => {
    locked = buildPayment({
      status: PaymentStatus.PARTIALLY_REFUNDED,
      refundedAmount: 5000,
      providerPaymentKey: 'pk-1',
    });

    const { payment } = await service.apply(
      'payment-1',
      buildToss({
        status: 'PARTIAL_CANCELED',
        balanceAmount: 0,
        cancels: [
          {
            cancelAmount: 5000,
            cancelReason: '부분',
            canceledAt: '2026-11-27T11:00:00+09:00',
            transactionKey: 'tx-1',
            cancelStatus: 'DONE',
          },
          {
            cancelAmount: 5000,
            cancelReason: '나머지',
            canceledAt: '2026-11-27T11:05:00+09:00',
            transactionKey: 'tx-2',
            cancelStatus: 'DONE',
          },
        ],
      }),
    );

    expect(payment.status).toBe(PaymentStatus.REFUNDED);
    expect(payment.refundedAmount).toBe(10000);
  });

  it('입금 전 결제가 토스에서 취소되면 결제를 CANCELED로 만든다', async () => {
    locked = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    const { payment, outcome } = await service.apply(
      'payment-1',
      buildToss({ status: 'CANCELED', balanceAmount: 0 }),
    );

    expect(outcome).toBe('VOIDED');
    expect(payment.status).toBe(PaymentStatus.CANCELED);
  });

  it('승인 전/실패 상태(ABORTED 등)는 주문을 건드리지 않는다(고객이 새 시도로 재결제)', async () => {
    const { outcome } = await service.apply('payment-1', buildToss({ status: 'ABORTED' }));

    expect(outcome).toBe('NOOP');
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });
});
