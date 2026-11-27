import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { OrderCancellationService } from './order-cancellation.service';
import { PaymentRefundService } from './payment-refund.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentAlertService } from './payment-alert.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { Order } from '../../order/domain/order.entity';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

describe('OrderCancellationService', () => {
  const buildOrder = (status: OrderStatus): Order =>
    ({
      id: 'order-1',
      orderNumber: 'G20261127-ABC',
      status,
      user: { email: 'customer@example.com' },
      recipientPhone: '010-1234-5678',
    }) as unknown as Order;

  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      method: PaymentMethod.CARD,
      status: PaymentStatus.CONFIRMED,
      amount: 10000,
      refundedAmount: 0,
      providerPaymentKey: 'pk-1',
      providerStatus: 'DONE',
      refundRequestAccountNumber: null,
      order: buildOrder(OrderStatus.PAID),
      ...overrides,
    }) as unknown as Payment;

  let order: Order;
  let payment: Payment | null;
  let paymentRepository: { findOne: jest.Mock };
  let orderService: jest.Mocked<
    Pick<
      OrderService,
      'findByIdForUser' | 'findByIdOrFail' | 'cancelOrder' | 'markRefunded' | 'holdPayment'
    >
  >;
  let refundService: jest.Mocked<Pick<PaymentRefundService, 'refund' | 'voidPendingPayment'>>;
  let reconcileService: jest.Mocked<Pick<PaymentReconcileService, 'syncFromPg'>>;
  let alertService: jest.Mocked<Pick<PaymentAlertService, 'notifyAdmins'>>;
  let service: OrderCancellationService;

  beforeEach(() => {
    order = buildOrder(OrderStatus.PAID);
    payment = buildPayment();
    paymentRepository = {
      findOne: jest.fn().mockImplementation(() => Promise.resolve(payment)),
    };
    orderService = {
      findByIdForUser: jest.fn().mockImplementation(() => Promise.resolve(order)),
      findByIdOrFail: jest.fn().mockImplementation(() => Promise.resolve(order)),
      cancelOrder: jest
        .fn()
        .mockImplementation(() => Promise.resolve({ ...order, status: OrderStatus.CANCELED })),
      markRefunded: jest.fn().mockResolvedValue(undefined),
      holdPayment: jest.fn().mockResolvedValue(undefined),
    };
    refundService = {
      refund: jest.fn().mockImplementation(() =>
        Promise.resolve({
          payment: { ...payment, status: PaymentStatus.REFUNDED },
          status: 'DONE',
        }),
      ),
      voidPendingPayment: jest.fn().mockResolvedValue('DONE'),
    };
    reconcileService = {
      syncFromPg: jest
        .fn()
        .mockImplementation((p) => Promise.resolve({ payment: p, outcome: 'NOOP' })),
    };
    alertService = { notifyAdmins: jest.fn() };
    service = new OrderCancellationService(
      paymentRepository as unknown as Repository<Payment>,
      orderService as unknown as OrderService,
      refundService as unknown as PaymentRefundService,
      reconcileService as unknown as PaymentReconcileService,
      alertService as unknown as PaymentAlertService,
      { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditLogService,
    );
  });

  it('결제가 끝난 카드 주문을 고객이 취소하면 환불을 먼저 하고 주문을 취소한다', async () => {
    const result = await service.cancelForCustomer('user-1', 'order-1', { reason: '단순 변심' });

    expect(result.refundStatus).toBe('DONE');
    expect(refundService.refund).toHaveBeenCalledWith(
      'payment-1',
      expect.objectContaining({
        reasonCategory: CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        actorEmail: 'customer@example.com',
      }),
    );
    expect(refundService.refund.mock.invocationCallOrder[0]).toBeLessThan(
      orderService.cancelOrder.mock.invocationCallOrder[0],
    );
    expect(orderService.cancelOrder).toHaveBeenCalledWith(
      'order-1',
      expect.objectContaining({ allowedFrom: [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID] }),
    );
  });

  it('환불이 거절되면 주문을 취소하지 않는다(고객이 계좌를 고쳐 다시 시도 가능)', async () => {
    refundService.refund.mockRejectedValue(new BadRequestException('환불에 실패했습니다'));

    await expect(
      service.cancelForCustomer('user-1', 'order-1', { reason: '변심' }),
    ).rejects.toThrow('환불에 실패했습니다');
    expect(orderService.cancelOrder).not.toHaveBeenCalled();
  });

  it('환불 결과를 모르면(결제사 응답 없음) 주문을 취소하지 않고 결제 보류로 발송만 막는다', async () => {
    refundService.refund.mockResolvedValue({
      payment: payment as Payment,
      status: 'PENDING',
    });

    const result = await service.cancelForCustomer('user-1', 'order-1', { reason: '변심' });

    expect(result.refundStatus).toBe('PENDING');
    expect(orderService.cancelOrder).not.toHaveBeenCalled();
    expect(orderService.holdPayment).toHaveBeenCalledWith(
      'order-1',
      expect.stringContaining('환불 결과 확인 중'),
    );
  });

  it('입금 완료된 가상계좌 주문은 환불계좌 없이 취소할 수 없다', async () => {
    payment = buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT });

    await expect(
      service.cancelForCustomer('user-1', 'order-1', { reason: '변심' }),
    ).rejects.toThrow('환불받을 계좌');
    expect(refundService.refund).not.toHaveBeenCalled();
  });

  it('입금 전 가상계좌 주문은 발급 계좌를 무효화하고, 주문 취소와 같은 트랜잭션에서 결제를 CANCELED로 만든다', async () => {
    order = buildOrder(OrderStatus.PENDING_PAYMENT);
    payment = buildPayment({
      method: PaymentMethod.VIRTUAL_ACCOUNT,
      status: PaymentStatus.PENDING,
      providerStatus: 'WAITING_FOR_DEPOSIT',
    });

    const result = await service.cancelForCustomer('user-1', 'order-1', { reason: '변심' });

    expect(result.refundStatus).toBe('NONE');
    expect(reconcileService.syncFromPg).toHaveBeenCalled();
    expect(refundService.voidPendingPayment).toHaveBeenCalledWith(payment, '변심');
    const options = orderService.cancelOrder.mock.calls[0][1];
    const manager = { update: jest.fn() };
    await options.withinTransaction?.(manager as never, order);
    expect(manager.update).toHaveBeenCalledWith(
      Payment,
      { id: 'payment-1', status: PaymentStatus.PENDING },
      { status: PaymentStatus.CANCELED },
    );
  });

  it('취소 직전 토스에 물어봤더니 입금돼 있으면 환불 흐름으로 바뀐다', async () => {
    order = buildOrder(OrderStatus.PENDING_PAYMENT);
    payment = buildPayment({ status: PaymentStatus.PENDING, providerStatus: 'IN_PROGRESS' });
    reconcileService.syncFromPg.mockResolvedValue({
      payment: buildPayment({ status: PaymentStatus.CONFIRMED }),
      outcome: 'PAID',
    });
    order = { ...order, status: OrderStatus.PAID } as Order;

    await service.cancelForCustomer('user-1', 'order-1', { reason: '변심' }).catch(() => undefined);

    expect(refundService.refund).toHaveBeenCalled();
    expect(refundService.voidPendingPayment).not.toHaveBeenCalled();
  });

  it('고객은 배송 준비(PREPARING)가 시작된 주문을 취소할 수 없다', async () => {
    order = buildOrder(OrderStatus.PREPARING);

    await expect(
      service.cancelForCustomer('user-1', 'order-1', { reason: '변심' }),
    ).rejects.toThrow(BadRequestException);
    expect(refundService.refund).not.toHaveBeenCalled();
  });

  it('수동 무통장입금 주문을 고객이 취소하면 주문만 취소하고 관리자에게 수동 환불을 요청한다', async () => {
    payment = buildPayment({ method: PaymentMethod.BANK_TRANSFER, providerPaymentKey: null });

    const result = await service.cancelForCustomer('user-1', 'order-1', { reason: '변심' });

    expect(result.refundStatus).toBe('MANUAL');
    expect(refundService.refund).not.toHaveBeenCalled();
    expect(alertService.notifyAdmins).toHaveBeenCalled();
  });

  it('자동만료는 결제가 확인된 주문을 취소하지 않는다(null 반환)', async () => {
    order = buildOrder(OrderStatus.PENDING_PAYMENT);
    payment = buildPayment({
      status: PaymentStatus.PENDING,
      providerStatus: 'WAITING_FOR_DEPOSIT',
    });
    reconcileService.syncFromPg.mockResolvedValue({
      payment: buildPayment({ status: PaymentStatus.CONFIRMED }),
      outcome: 'PAID',
    });

    await expect(service.cancelOverdue(order)).resolves.toBeNull();
    expect(orderService.cancelOrder).not.toHaveBeenCalled();
    expect(refundService.refund).not.toHaveBeenCalled();
  });

  it('환불은 됐는데 그 사이 발송돼 주문 취소가 실패하면 관리자에게 알린다', async () => {
    orderService.cancelOrder.mockRejectedValue(new BadRequestException('상태 변경 불가'));

    await expect(
      service.cancelForCustomer('user-1', 'order-1', { reason: '변심' }),
    ).rejects.toThrow('환불은 완료되었지만');
    expect(alertService.notifyAdmins).toHaveBeenCalledWith(
      '환불 후 주문 취소 실패',
      expect.any(String),
    );
  });

  describe('refundForAdmin', () => {
    it('발송 후 전액 환불이면 주문을 REFUNDED로 표시한다', async () => {
      payment = buildPayment({ order: buildOrder(OrderStatus.DELIVERED) });
      refundService.refund.mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.REFUNDED }),
        status: 'DONE',
      });

      await service.refundForAdmin(
        'payment-1',
        { reason: '파손', reasonCategory: CancellationReasonCategory.DAMAGED_OR_DEFECTIVE },
        'admin@example.com',
      );

      expect(orderService.markRefunded).toHaveBeenCalledWith(
        'order-1',
        'admin@example.com',
        '파손',
      );
      expect(orderService.cancelOrder).not.toHaveBeenCalled();
    });

    it('발송 전 주문의 부분 환불은 주문을 그대로 둔다', async () => {
      refundService.refund.mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.PARTIALLY_REFUNDED }),
        status: 'DONE',
      });

      await service.refundForAdmin(
        'payment-1',
        {
          reason: '일부 품절',
          reasonCategory: CancellationReasonCategory.OUT_OF_STOCK,
          amount: 3000,
        },
        'admin@example.com',
      );

      expect(refundService.refund).toHaveBeenCalledWith(
        'payment-1',
        expect.objectContaining({ amount: 3000 }),
      );
      expect(orderService.cancelOrder).not.toHaveBeenCalled();
      expect(orderService.markRefunded).not.toHaveBeenCalled();
    });

    it('발송 전 주문의 전액 환불은 주문도 함께 취소한다(재고 복구)', async () => {
      await service.refundForAdmin(
        'payment-1',
        { reason: '품절', reasonCategory: CancellationReasonCategory.OUT_OF_STOCK },
        'admin@example.com',
      );

      expect(orderService.cancelOrder).toHaveBeenCalled();
    });
  });
});
