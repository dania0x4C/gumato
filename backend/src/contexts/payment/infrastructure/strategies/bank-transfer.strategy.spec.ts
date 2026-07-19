import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { BankTransferStrategy } from './bank-transfer.strategy';
import { Payment } from '../../domain/payment.entity';
import { PaymentStatus } from '../../domain/payment-status.enum';
import { OrderService } from '../../../order/order.service';
import { NotificationService } from '../../../../core/notification/notification.interface';

describe('BankTransferStrategy.confirm', () => {
  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      status: PaymentStatus.PENDING,
      order: { id: 'order-1', recipientPhone: '010-1234-5678' },
      ...overrides,
    }) as unknown as Payment;

  let paymentRepository: jest.Mocked<Pick<Repository<Payment>, 'create' | 'save' | 'update'>>;
  let dataSource: { transaction: jest.Mock };
  let orderService: jest.Mocked<Pick<OrderService, 'markPaidWithinTransaction'>>;
  let notificationService: jest.Mocked<NotificationService>;
  let queryBuilderMock: {
    leftJoinAndSelect: jest.Mock;
    setLock: jest.Mock;
    where: jest.Mock;
    getOne: jest.Mock;
  };
  let strategy: BankTransferStrategy;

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
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    orderService = { markPaidWithinTransaction: jest.fn().mockResolvedValue(undefined) };
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };

    strategy = new BankTransferStrategy(
      paymentRepository as unknown as Repository<Payment>,
      dataSource as unknown as DataSource,
      orderService as unknown as OrderService,
      notificationService,
    );
  });

  it('잠금 조회 시 order 관계를 명시적으로 조인해서, 반환된 결제에 order가 포함된다', async () => {
    // QueryBuilder는 eager:true를 자동 적용하지 않으므로, 조인이 빠지면 order가 undefined가 되어
    // 이후 응답 변환(payment.order.id 접근)에서 500 에러가 나는 실제 버그가 있었습니다.
    const lockedPaymentWithOrder = buildPayment();
    queryBuilderMock.getOne.mockResolvedValue(lockedPaymentWithOrder);

    const result = await strategy.confirm(buildPayment());

    expect(queryBuilderMock.leftJoinAndSelect).toHaveBeenCalledWith('payment.order', 'order');
    expect(result.order).toBeDefined();
    expect(result.order.id).toBe('order-1');
    expect(result.status).toBe(PaymentStatus.CONFIRMED);
  });

  it('이미 처리된(PENDING이 아닌) 결제는 확인을 거부한다', async () => {
    queryBuilderMock.getOne.mockResolvedValue(buildPayment({ status: PaymentStatus.CONFIRMED }));

    await expect(strategy.confirm(buildPayment())).rejects.toThrow(BadRequestException);
    expect(orderService.markPaidWithinTransaction).not.toHaveBeenCalled();
  });

  describe('refund', () => {
    it('환불 계좌를 함께 넘기면 refundAccount 컬럼에 저장한다', async () => {
      const payment = buildPayment({ status: PaymentStatus.CONFIRMED });

      const result = await strategy.refund(payment, '단순 변심', '국민은행 123-456 홍길동');

      expect(paymentRepository.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'payment-1' }),
        expect.objectContaining({ refundAccount: '국민은행 123-456 홍길동' }),
      );
      expect(result.refundAccount).toBe('국민은행 123-456 홍길동');
    });

    it('환불 계좌 없이 호출하면 null로 저장한다', async () => {
      const payment = buildPayment({ status: PaymentStatus.CONFIRMED });

      await strategy.refund(payment, '단순 변심');

      expect(paymentRepository.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ refundAccount: null }),
      );
    });

    it('이미 처리된 결제는 환불을 거부한다', async () => {
      paymentRepository.update.mockResolvedValue({ affected: 0 } as never);
      const payment = buildPayment({ status: PaymentStatus.REFUNDED });

      await expect(strategy.refund(payment, '단순 변심')).rejects.toThrow(BadRequestException);
    });
  });
});
