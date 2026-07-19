import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { CardStrategy } from './card.strategy';
import { Payment } from '../../domain/payment.entity';
import { PaymentStatus } from '../../domain/payment-status.enum';
import { Order } from '../../../order/domain/order.entity';
import { OrderService } from '../../../order/order.service';
import { NotificationService } from '../../../../core/notification/notification.interface';

describe('CardStrategy', () => {
  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      amount: 13000,
      status: PaymentStatus.PENDING,
      providerPaymentKey: null,
      order: { id: 'order-1', recipientPhone: '010-1234-5678' },
      ...overrides,
    }) as unknown as Payment;

  let paymentRepository: jest.Mocked<Pick<Repository<Payment>, 'create' | 'save' | 'update'>>;
  let dataSource: { transaction: jest.Mock };
  let orderService: jest.Mocked<Pick<OrderService, 'markPaidWithinTransaction'>>;
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let notificationService: jest.Mocked<Pick<NotificationService, 'send'>>;
  let queryBuilderMock: {
    leftJoinAndSelect: jest.Mock;
    setLock: jest.Mock;
    where: jest.Mock;
    getOne: jest.Mock;
  };
  let fetchMock: jest.Mock;
  let strategy: CardStrategy;

  beforeEach(() => {
    queryBuilderMock = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
    };
    const managerMock = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
    };
    dataSource = {
      transaction: jest
        .fn()
        .mockImplementation((cb) => cb(managerMock as unknown as EntityManager)),
    };
    paymentRepository = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    orderService = { markPaidWithinTransaction: jest.fn().mockResolvedValue(undefined) };
    configService = { get: jest.fn().mockReturnValue('toss-secret-key') };
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    strategy = new CardStrategy(
      paymentRepository as unknown as Repository<Payment>,
      dataSource as unknown as DataSource,
      orderService as unknown as OrderService,
      configService as unknown as ConfigService,
      notificationService as unknown as NotificationService,
    );
  });

  describe('initiate', () => {
    it('주문 총액으로 PENDING 결제를 생성한다', async () => {
      const order = { id: 'order-1', totalAmount: 13000 } as unknown as Order;

      await strategy.initiate(order, { depositorName: '홍길동' });

      expect(paymentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: PaymentStatus.PENDING, amount: 13000 }),
      );
    });
  });

  describe('confirm', () => {
    it('시크릿 키가 설정되지 않으면 503을 던진다', async () => {
      configService.get.mockReturnValue('');

      await expect(strategy.confirm(buildPayment(), { paymentKey: 'key' })).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('paymentKey가 없으면 400을 던진다', async () => {
      await expect(strategy.confirm(buildPayment())).rejects.toThrow(BadRequestException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('프론트가 전달한 금액이 저장된 결제 금액과 다르면 토스 API를 호출하지 않고 거부한다', async () => {
      await expect(
        strategy.confirm(buildPayment({ amount: 13000 }), { paymentKey: 'key', amount: 1 }),
      ).rejects.toThrow(BadRequestException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('토스 승인에 성공하면 결제를 확정하고 providerPaymentKey를 저장한다', async () => {
      fetchMock.mockResolvedValue({ ok: true });
      queryBuilderMock.getOne.mockResolvedValue(buildPayment());

      const result = await strategy.confirm(buildPayment(), {
        paymentKey: 'toss-payment-key',
        amount: 13000,
      });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.tosspayments.com/v1/payments/confirm',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: `Basic ${Buffer.from('toss-secret-key:').toString('base64')}`,
          }),
        }),
      );
      expect(orderService.markPaidWithinTransaction).toHaveBeenCalled();
      expect(result.status).toBe(PaymentStatus.CONFIRMED);
      expect(result.providerPaymentKey).toBe('toss-payment-key');
    });

    it('결제 확정 후 카드결제 완료 알림을 보낸다 (기존엔 카드결제는 완료 알림이 아예 없었음)', async () => {
      fetchMock.mockResolvedValue({ ok: true });
      queryBuilderMock.getOne.mockResolvedValue(buildPayment());

      await strategy.confirm(buildPayment(), { paymentKey: 'toss-payment-key', amount: 13000 });

      expect(notificationService.send).toHaveBeenCalledWith(
        '010-1234-5678',
        expect.stringContaining('결제가 완료'),
      );
    });

    it('토스 승인 API가 실패 응답을 반환하면 거부하고 주문 상태를 바꾸지 않는다', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ message: '거절된 카드입니다.' }),
      });

      await expect(
        strategy.confirm(buildPayment(), { paymentKey: 'key', amount: 13000 }),
      ).rejects.toThrow('거절된 카드입니다.');
      expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
    });

    it('이미 처리된(PENDING이 아닌) 결제는 잠금 조회 이후 거부한다', async () => {
      fetchMock.mockResolvedValue({ ok: true });
      queryBuilderMock.getOne.mockResolvedValue(buildPayment({ status: PaymentStatus.CONFIRMED }));

      await expect(
        strategy.confirm(buildPayment(), { paymentKey: 'key', amount: 13000 }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('refund', () => {
    it('providerPaymentKey가 없으면 거부한다', async () => {
      await expect(
        strategy.refund(buildPayment({ providerPaymentKey: null }), '사유'),
      ).rejects.toThrow(BadRequestException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('토스 취소 API를 호출해 성공하면 REFUNDED로 변경한다', async () => {
      fetchMock.mockResolvedValue({ ok: true });

      const result = await strategy.refund(
        buildPayment({ providerPaymentKey: 'toss-payment-key' }),
        '고객 요청',
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.tosspayments.com/v1/payments/toss-payment-key/cancel',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(result.status).toBe(PaymentStatus.REFUNDED);
      expect(paymentRepository.update).toHaveBeenCalledWith(
        { id: 'payment-1', status: PaymentStatus.CONFIRMED },
        expect.objectContaining({ status: PaymentStatus.REFUNDED, refundReason: '고객 요청' }),
      );
    });

    it('토스 취소 API가 실패 응답을 반환하면 거부하고 DB를 바꾸지 않는다', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ message: '이미 취소된 결제입니다.' }),
      });

      await expect(
        strategy.refund(buildPayment({ providerPaymentKey: 'toss-payment-key' }), '사유'),
      ).rejects.toThrow('이미 취소된 결제입니다.');
      expect(paymentRepository.update).not.toHaveBeenCalled();
    });
  });
});
