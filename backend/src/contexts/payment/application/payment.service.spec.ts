import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { PaymentService } from './payment.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { PaymentStrategy } from '../domain/payment-strategy.interface';
import { OrderService } from '../../order/order.service';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { InitiatePaymentDto } from '../dto/initiate-payment.dto';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

describe('PaymentService', () => {
  const buildOrder = (
    status: OrderStatus = OrderStatus.PENDING_PAYMENT,
    paymentDueAt: Date | null = null,
    shippedAt: Date | null = null,
  ) =>
    ({
      id: 'order-1',
      status,
      totalAmount: 10000,
      paymentDueAt,
      shippedAt,
      recipientName: '홍길동',
    }) as never;

  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      order: buildOrder(),
      method: PaymentMethod.BANK_TRANSFER,
      status: PaymentStatus.PENDING,
      amount: 10000,
      depositorName: '홍길동',
      confirmedAt: null,
      refundedAt: null,
      refundReason: null,
      ...overrides,
    }) as Payment;

  let paymentRepository: jest.Mocked<
    Pick<Repository<Payment>, 'findOne' | 'update' | 'find' | 'save'>
  >;
  let orderService: jest.Mocked<
    Pick<OrderService, 'findByIdForUser' | 'findByOrderNumberForGuest' | 'cancelOrderAsAdmin'>
  >;
  let bankTransferStrategy: jest.Mocked<PaymentStrategy>;
  let cardStrategy: jest.Mocked<PaymentStrategy>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: PaymentService;

  beforeEach(() => {
    paymentRepository = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn().mockImplementation((payment) => Promise.resolve(payment)),
    };
    orderService = {
      findByIdForUser: jest.fn(),
      findByOrderNumberForGuest: jest.fn(),
      cancelOrderAsAdmin: jest.fn().mockResolvedValue(undefined),
    };
    bankTransferStrategy = {
      method: PaymentMethod.BANK_TRANSFER,
      initiate: jest.fn(),
      confirm: jest.fn(),
      refund: jest.fn(),
    };
    cardStrategy = {
      method: PaymentMethod.CARD,
      initiate: jest.fn(),
      confirm: jest.fn(),
      refund: jest.fn(),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new PaymentService(
      [bankTransferStrategy, cardStrategy],
      paymentRepository as unknown as Repository<Payment>,
      orderService as unknown as OrderService,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('initiate', () => {
    const dto: InitiatePaymentDto = { orderId: 'order-1', depositorName: '홍길동' };

    it('결제 대기 상태가 아닌 주문이면 거부한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder(OrderStatus.PAID));

      await expect(service.initiate('user-1', dto)).rejects.toThrow(BadRequestException);
      expect(bankTransferStrategy.initiate).not.toHaveBeenCalled();
    });

    it('이미 PENDING 결제가 있으면 새로 만들지 않고 기존 결제를 그대로 반환한다(중복 클릭 방지)', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      const existing = buildPayment();
      paymentRepository.findOne.mockResolvedValue(existing);

      const result = await service.initiate('user-1', dto);

      expect(result).toBe(existing);
      expect(bankTransferStrategy.initiate).not.toHaveBeenCalled();
    });

    it('이미 CONFIRMED/REFUNDED 등 종결된 결제가 있으면 에러를 던진다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED }),
      );

      await expect(service.initiate('user-1', dto)).rejects.toThrow(BadRequestException);
    });

    it('결제 요청이 없으면 기본값인 무통장입금 전략으로 위임한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(null);
      bankTransferStrategy.initiate.mockResolvedValue(buildPayment());

      await service.initiate('user-1', dto);

      expect(bankTransferStrategy.initiate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1' }),
        { depositorName: '홍길동' },
      );
    });

    it('지원하지 않는 결제수단을 요청하면 에러를 던진다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.initiate('user-1', { ...dto, method: PaymentMethod.KAKAO_PAY }),
      ).rejects.toThrow(BadRequestException);
    });

    it('무통장입금인데 입금자명이 없으면 거부한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.initiate('user-1', { orderId: 'order-1' } as InitiatePaymentDto),
      ).rejects.toThrow(BadRequestException);
      expect(bankTransferStrategy.initiate).not.toHaveBeenCalled();
    });

    it('카드 등 PG 결제수단은 입금자명 없이 시작할 수 있고, 주문자 이름을 대신 전달한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(null);
      cardStrategy.initiate.mockResolvedValue(buildPayment({ method: PaymentMethod.CARD }));

      await service.initiate('user-1', {
        orderId: 'order-1',
        method: PaymentMethod.CARD,
      } as InitiatePaymentDto);

      expect(cardStrategy.initiate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1' }),
        { depositorName: '홍길동' },
      );
    });
  });

  describe('initiateForGuest', () => {
    const guestDto = {
      orderNumber: 'G20260716-ABC123',
      recipientPhone: '010-1234-5678',
      depositorName: '홍길동',
    };

    it('주문번호+연락처로 찾은 비회원 주문에 대해 결제를 시작한다', async () => {
      orderService.findByOrderNumberForGuest.mockResolvedValue(buildOrder());
      paymentRepository.findOne.mockResolvedValue(null);
      bankTransferStrategy.initiate.mockResolvedValue(buildPayment());

      await service.initiateForGuest(guestDto);

      expect(orderService.findByOrderNumberForGuest).toHaveBeenCalledWith({
        orderNumber: guestDto.orderNumber,
        recipientPhone: guestDto.recipientPhone,
      });
      expect(bankTransferStrategy.initiate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1' }),
        { depositorName: '홍길동' },
      );
    });

    it('회원용 initiate와 동일하게 결제 대기 상태가 아니면 거부한다', async () => {
      orderService.findByOrderNumberForGuest.mockResolvedValue(buildOrder(OrderStatus.PAID));

      await expect(service.initiateForGuest(guestDto)).rejects.toThrow(BadRequestException);
      expect(bankTransferStrategy.initiate).not.toHaveBeenCalled();
    });
  });

  describe('confirm', () => {
    it('PENDING 상태가 아닌 결제는 확인 처리를 거부한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED }),
      );

      await expect(service.confirm('payment-1', 'admin@example.com')).rejects.toThrow(
        BadRequestException,
      );
      expect(bankTransferStrategy.confirm).not.toHaveBeenCalled();
    });

    it('PENDING 상태 결제는 전략의 confirm으로 위임한다', async () => {
      const payment = buildPayment();
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.confirm.mockResolvedValue({
        ...payment,
        status: PaymentStatus.CONFIRMED,
      });

      await service.confirm('payment-1', 'admin@example.com');

      expect(bankTransferStrategy.confirm).toHaveBeenCalledWith(payment);
    });

    it('입금 기한이 지난 주문의 결제는 확인 처리를 거부한다', async () => {
      const overdueOrder = buildOrder(OrderStatus.PENDING_PAYMENT, new Date(Date.now() - 1000));
      paymentRepository.findOne.mockResolvedValue(buildPayment({ order: overdueOrder }));

      await expect(service.confirm('payment-1', 'admin@example.com')).rejects.toThrow(
        BadRequestException,
      );
      expect(bankTransferStrategy.confirm).not.toHaveBeenCalled();
    });

    it('입금 기한 전의 주문은 정상적으로 확인 처리된다', async () => {
      const dueSoonOrder = buildOrder(
        OrderStatus.PENDING_PAYMENT,
        new Date(Date.now() + 1000 * 60),
      );
      const payment = buildPayment({ order: dueSoonOrder });
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.confirm.mockResolvedValue({
        ...payment,
        status: PaymentStatus.CONFIRMED,
      });

      await service.confirm('payment-1', 'admin@example.com');

      expect(bankTransferStrategy.confirm).toHaveBeenCalledWith(payment);
    });

    it('감사로그에 입금확인 이력을 남긴다', async () => {
      const payment = buildPayment();
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.confirm.mockResolvedValue({
        ...payment,
        status: PaymentStatus.CONFIRMED,
      });

      await service.confirm('payment-1', 'admin@example.com');

      expect(auditLogService.record).toHaveBeenCalledWith(
        'payment.confirm',
        'admin@example.com',
        'payment-1',
        expect.objectContaining({ amount: expect.any(Number) }),
      );
    });
  });

  describe('confirmBulk', () => {
    it('일부가 실패해도(PENDING 아님 등) 나머지 정상 건은 계속 처리하고 결과를 나눠 반환한다', async () => {
      const okPayment = buildPayment({ id: 'payment-ok' });
      const alreadyConfirmedPayment = buildPayment({
        id: 'payment-bad',
        status: PaymentStatus.CONFIRMED,
      });
      paymentRepository.findOne.mockImplementation(
        (options: { where: { id: string } }) =>
          Promise.resolve(
            options.where.id === 'payment-ok' ? okPayment : alreadyConfirmedPayment,
          ) as never,
      );
      bankTransferStrategy.confirm.mockResolvedValue({
        ...okPayment,
        status: PaymentStatus.CONFIRMED,
      });

      const result = await service.confirmBulk(['payment-ok', 'payment-bad'], 'admin@example.com');

      expect(result.confirmed).toEqual(['payment-ok']);
      expect(result.failed).toEqual([
        { paymentId: 'payment-bad', reason: '입금 대기 상태의 결제만 확인 처리할 수 있습니다.' },
      ]);
      // 실패한 건 때문에 성공한 건의 감사로그 기록까지 막히면 안 됩니다.
      expect(auditLogService.record).toHaveBeenCalledWith(
        'payment.confirm',
        'admin@example.com',
        'payment-ok',
        expect.anything(),
      );
    });

    it('전부 성공하면 confirmed에 전부, failed는 빈 배열이다', async () => {
      const payment = buildPayment();
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.confirm.mockResolvedValue({
        ...payment,
        status: PaymentStatus.CONFIRMED,
      });

      const result = await service.confirmBulk(['payment-1'], 'admin@example.com');

      expect(result.confirmed).toEqual(['payment-1']);
      expect(result.failed).toEqual([]);
    });
  });

  describe('confirmCardPayment', () => {
    it('카드 결제가 아니면 거부한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ method: PaymentMethod.BANK_TRANSFER }),
      );

      await expect(service.confirmCardPayment('payment-1', 'key', 10000)).rejects.toThrow(
        BadRequestException,
      );
      expect(cardStrategy.confirm).not.toHaveBeenCalled();
    });

    it('PENDING 상태가 아니면 거부한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ method: PaymentMethod.CARD, status: PaymentStatus.CONFIRMED }),
      );

      await expect(service.confirmCardPayment('payment-1', 'key', 10000)).rejects.toThrow(
        BadRequestException,
      );
      expect(cardStrategy.confirm).not.toHaveBeenCalled();
    });

    it('PENDING 상태의 카드 결제는 paymentKey/amount를 담아 전략에 위임한다', async () => {
      const payment = buildPayment({ method: PaymentMethod.CARD });
      paymentRepository.findOne.mockResolvedValue(payment);
      cardStrategy.confirm.mockResolvedValue({ ...payment, status: PaymentStatus.CONFIRMED });

      await service.confirmCardPayment('payment-1', 'toss-payment-key', 10000);

      expect(cardStrategy.confirm).toHaveBeenCalledWith(payment, {
        paymentKey: 'toss-payment-key',
        amount: 10000,
      });
    });
  });

  describe('refund', () => {
    it('CONFIRMED 상태가 아닌 결제는 환불을 거부한다', async () => {
      paymentRepository.findOne.mockResolvedValue(buildPayment({ status: PaymentStatus.PENDING }));

      await expect(
        service.refund(
          'payment-1',
          '단순 변심',
          'admin@example.com',
          CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(bankTransferStrategy.refund).not.toHaveBeenCalled();
    });

    it('CONFIRMED 상태 결제는 전략의 refund로 위임하고 감사로그를 남긴다', async () => {
      const payment = buildPayment({ status: PaymentStatus.CONFIRMED });
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.refund.mockResolvedValue({ ...payment, status: PaymentStatus.REFUNDED });

      await service.refund(
        'payment-1',
        '단순 변심',
        'admin@example.com',
        CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
      );

      expect(bankTransferStrategy.refund).toHaveBeenCalledWith(payment, '단순 변심', undefined);
      expect(paymentRepository.update).toHaveBeenCalledWith('payment-1', {
        refundReasonCategory: CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
      });
      expect(auditLogService.record).toHaveBeenCalledWith(
        'payment.refund',
        'admin@example.com',
        'payment-1',
        expect.objectContaining({ reason: '단순 변심' }),
      );
    });

    it('환불 계좌가 주어지면 전략과 감사로그 모두에 함께 전달한다', async () => {
      const payment = buildPayment({ status: PaymentStatus.CONFIRMED });
      paymentRepository.findOne.mockResolvedValue(payment);
      bankTransferStrategy.refund.mockResolvedValue({ ...payment, status: PaymentStatus.REFUNDED });

      await service.refund(
        'payment-1',
        '단순 변심',
        'admin@example.com',
        CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        '국민은행 123-456 홍길동',
      );

      expect(bankTransferStrategy.refund).toHaveBeenCalledWith(
        payment,
        '단순 변심',
        '국민은행 123-456 홍길동',
      );
      expect(auditLogService.record).toHaveBeenCalledWith(
        'payment.refund',
        'admin@example.com',
        'payment-1',
        expect.objectContaining({ refundAccount: '국민은행 123-456 홍길동' }),
      );
    });

    it.each([OrderStatus.PENDING_PAYMENT, OrderStatus.PAID, OrderStatus.PREPARING])(
      '발송 전(%s) 주문의 결제가 환불되면 주문도 자동으로 취소해 재고를 복구한다',
      async (status) => {
        const order = buildOrder(status);
        const payment = buildPayment({ status: PaymentStatus.CONFIRMED, order });
        paymentRepository.findOne.mockResolvedValue(payment);
        bankTransferStrategy.refund.mockResolvedValue({
          ...payment,
          status: PaymentStatus.REFUNDED,
        });

        await service.refund(
          'payment-1',
          '단순 변심',
          'admin@example.com',
          CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        );

        expect(orderService.cancelOrderAsAdmin).toHaveBeenCalledWith(
          'order-1',
          '결제 환불로 인한 자동 취소',
          'admin@example.com',
          CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        );
      },
    );

    it.each([OrderStatus.SHIPPED, OrderStatus.DELIVERED])(
      '발송 이후(%s) 주문의 결제가 환불되어도 주문 상태/재고는 자동으로 건드리지 않는다',
      async (status) => {
        const order = buildOrder(status);
        const payment = buildPayment({ status: PaymentStatus.CONFIRMED, order });
        paymentRepository.findOne.mockResolvedValue(payment);
        bankTransferStrategy.refund.mockResolvedValue({
          ...payment,
          status: PaymentStatus.REFUNDED,
        });

        await service.refund(
          'payment-1',
          '단순 변심',
          'admin@example.com',
          CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        );

        expect(orderService.cancelOrderAsAdmin).not.toHaveBeenCalled();
      },
    );
  });

  describe('requestRefundForUser (고객 환불 요청)', () => {
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const shippedRecently = new Date(Date.now() - ONE_DAY_MS);
    const shippedTooLongAgo = new Date(Date.now() - 31 * ONE_DAY_MS);

    it('CONFIRMED 상태가 아닌 결제는 거부한다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, shippedRecently);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.PENDING, order }),
      );

      await expect(
        service.requestRefundForUser(
          'user-1',
          'order-1',
          '파손됨',
          CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(paymentRepository.save).not.toHaveBeenCalled();
    });

    it('이미 접수된 환불 요청이 있으면 중복 요청을 거부한다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, shippedRecently);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({
          status: PaymentStatus.CONFIRMED,
          order,
          refundRequestedAt: new Date(),
        }),
      );

      await expect(
        service.requestRefundForUser(
          'user-1',
          'order-1',
          '파손됨',
          CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(paymentRepository.save).not.toHaveBeenCalled();
    });

    it.each([OrderStatus.PENDING_PAYMENT, OrderStatus.PAID, OrderStatus.PREPARING])(
      '발송 전(%s) 주문은 주문취소를 안내하며 거부한다',
      async (status) => {
        const order = buildOrder(status);
        orderService.findByIdForUser.mockResolvedValue(order);
        paymentRepository.findOne.mockResolvedValue(
          buildPayment({ status: PaymentStatus.CONFIRMED, order }),
        );

        await expect(
          service.requestRefundForUser(
            'user-1',
            'order-1',
            '파손됨',
            CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
          ),
        ).rejects.toThrow(BadRequestException);
        expect(paymentRepository.save).not.toHaveBeenCalled();
      },
    );

    it('발송 후에는 단순변심 등 허용되지 않은 사유를 거부한다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, shippedRecently);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, order }),
      );

      await expect(
        service.requestRefundForUser(
          'user-1',
          'order-1',
          '그냥 변심',
          CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(paymentRepository.save).not.toHaveBeenCalled();
    });

    it('발송 정보(shippedAt)가 없으면 기간을 확인할 수 없어 거부한다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, null);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, order }),
      );

      await expect(
        service.requestRefundForUser(
          'user-1',
          'order-1',
          '파손됨',
          CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('발송 후 30일이 지나면 기간 만료로 거부한다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, shippedTooLongAgo);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, order }),
      );

      await expect(
        service.requestRefundForUser(
          'user-1',
          'order-1',
          '파손됨',
          CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('발송 후 30일 이내 하자/오배송 사유면 요청을 접수한다(즉시 환불되지 않음)', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, null, shippedRecently);
      orderService.findByIdForUser.mockResolvedValue(order);
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, order }),
      );

      const result = await service.requestRefundForUser(
        'user-1',
        'order-1',
        '박스가 파손되어 왔어요',
        CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
      );

      expect(result.refundRequestedAt).toBeInstanceOf(Date);
      expect(result.refundRequestReason).toBe('박스가 파손되어 왔어요');
      expect(result.refundRequestReasonCategory).toBe(
        CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
      );
      expect(result.status).toBe(PaymentStatus.CONFIRMED);
      expect(bankTransferStrategy.refund).not.toHaveBeenCalled();
    });
  });

  describe('rejectRefundRequest', () => {
    it('대기 중인 환불 요청이 없으면 거부한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, refundRequestedAt: null }),
      );

      await expect(service.rejectRefundRequest('payment-1', 'admin@example.com')).rejects.toThrow(
        BadRequestException,
      );
      expect(paymentRepository.save).not.toHaveBeenCalled();
    });

    it('요청을 반려하면 요청 필드를 지우고 감사로그를 남긴다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({
          status: PaymentStatus.CONFIRMED,
          refundRequestedAt: new Date(),
          refundRequestReason: '파손됨',
          refundRequestReasonCategory: CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        }),
      );

      const result = await service.rejectRefundRequest(
        'payment-1',
        'admin@example.com',
        '증빙 사진 미제출',
      );

      expect(result.refundRequestedAt).toBeNull();
      expect(result.refundRequestReason).toBeNull();
      expect(result.refundRequestReasonCategory).toBeNull();
      expect(result.status).toBe(PaymentStatus.CONFIRMED);
      expect(auditLogService.record).toHaveBeenCalledWith(
        'payment.refund_request_reject',
        'admin@example.com',
        'payment-1',
        { adminNote: '증빙 사진 미제출' },
      );
    });
  });

  describe('findAllForAdmin', () => {
    it('orderIds가 비어있으면 조회 없이 빈 배열을 반환한다', async () => {
      const result = await service.findAllForAdmin([]);

      expect(result).toEqual([]);
      expect(paymentRepository.find).not.toHaveBeenCalled();
    });

    it('orderIds를 지정하면 해당 주문들의 결제만 조회한다', async () => {
      const payments = [buildPayment()];
      paymentRepository.find.mockResolvedValue(payments);

      const result = await service.findAllForAdmin(['order-1', 'order-2']);

      expect(paymentRepository.find).toHaveBeenCalledWith({
        where: { order: { id: expect.anything() } },
        order: { createdAt: 'DESC' },
      });
      expect(result).toBe(payments);
    });
  });
});
