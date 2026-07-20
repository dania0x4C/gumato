import { Repository } from 'typeorm';
import { AnalyticsService } from './analytics.service';
import { Payment } from '../payment/domain/payment.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { Product } from '../product/domain/product.entity';
import { AnalyticsGranularity, RevenueQueryDto } from './dto/revenue-query.dto';

// select/addSelect/groupBy/orderBy/limit 등 체이닝되는 QueryBuilder 메서드를 전부
// this를 반환하도록 흉내내고, 마지막 getRawMany/getOne만 실제 결과를 돌려줍니다.
const buildChainableQueryBuilder = (rawMany: unknown[]): Record<string, jest.Mock> => {
  const qb: Record<string, jest.Mock> = {};
  const chainable = [
    'innerJoin',
    'where',
    'andWhere',
    'select',
    'addSelect',
    'groupBy',
    'orderBy',
    'limit',
  ];
  for (const method of chainable) {
    qb[method] = jest.fn().mockReturnValue(qb);
  }
  qb.getRawMany = jest.fn().mockResolvedValue(rawMany);
  return qb;
};

describe('AnalyticsService', () => {
  let paymentRepository: jest.Mocked<Pick<Repository<Payment>, 'createQueryBuilder'>>;
  let orderItemRepository: jest.Mocked<Pick<Repository<OrderItem>, 'createQueryBuilder'>>;
  let productRepository: jest.Mocked<Pick<Repository<Product>, 'find'>>;
  let service: AnalyticsService;

  beforeEach(() => {
    paymentRepository = { createQueryBuilder: jest.fn() };
    orderItemRepository = { createQueryBuilder: jest.fn() };
    productRepository = { find: jest.fn() };

    service = new AnalyticsService(
      paymentRepository as unknown as Repository<Payment>,
      orderItemRepository as unknown as Repository<OrderItem>,
      productRepository as unknown as Repository<Product>,
    );
  });

  describe('getRevenueByPeriod', () => {
    it('DECIMAL 컬럼이 문자열로 와도 숫자로 변환하고, null 합계는 0으로 처리하며 마진(profit)을 계산한다', async () => {
      const revenueQb = buildChainableQueryBuilder([
        {
          period: '2026-07-01',
          itemsRevenue: '10000',
          shippingRevenue: '3000',
          totalRevenue: '13000',
          orderCount: '2',
        },
        {
          period: '2026-07-02',
          itemsRevenue: null,
          shippingRevenue: null,
          totalRevenue: null,
          orderCount: '0',
        },
      ]);
      const refundQb = buildChainableQueryBuilder([
        { period: '2026-07-01', refundCount: '1', refundAmount: '2000' },
      ]);
      paymentRepository.createQueryBuilder
        .mockReturnValueOnce(revenueQb as never)
        .mockReturnValueOnce(refundQb as never);
      const costQb = buildChainableQueryBuilder([{ period: '2026-07-01', cost: '4000' }]);
      orderItemRepository.createQueryBuilder.mockReturnValue(costQb as never);

      const result = await service.getRevenueByPeriod({
        granularity: AnalyticsGranularity.DAY,
      } as RevenueQueryDto);

      expect(result).toEqual([
        {
          period: '2026-07-01',
          itemsRevenue: 10000,
          shippingRevenue: 3000,
          totalRevenue: 13000,
          itemsCost: 4000,
          profit: 6000,
          orderCount: 2,
          refundCount: 1,
          refundAmount: 2000,
        },
        {
          period: '2026-07-02',
          itemsRevenue: 0,
          shippingRevenue: 0,
          totalRevenue: 0,
          itemsCost: 0,
          profit: 0,
          orderCount: 0,
          refundCount: 0,
          refundAmount: 0,
        },
      ]);
    });

    it('from/to가 주어지면 결제확인 시각과 환불 시각 범위로 각각 필터링한다', async () => {
      const revenueQb = buildChainableQueryBuilder([]);
      const refundQb = buildChainableQueryBuilder([]);
      paymentRepository.createQueryBuilder
        .mockReturnValueOnce(revenueQb as never)
        .mockReturnValueOnce(refundQb as never);
      const costQb = buildChainableQueryBuilder([]);
      orderItemRepository.createQueryBuilder.mockReturnValue(costQb as never);

      await service.getRevenueByPeriod({
        granularity: AnalyticsGranularity.MONTH,
        from: '2026-01-01',
        to: '2026-12-31',
      } as RevenueQueryDto);

      expect(revenueQb.andWhere).toHaveBeenCalledWith('payment.confirmedAt >= :from', {
        from: '2026-01-01',
      });
      expect(revenueQb.andWhere).toHaveBeenCalledWith('payment.confirmedAt <= :to', {
        to: '2026-12-31',
      });
      expect(refundQb.andWhere).toHaveBeenCalledWith('payment.refundedAt >= :from', {
        from: '2026-01-01',
      });
      expect(refundQb.andWhere).toHaveBeenCalledWith('payment.refundedAt <= :to', {
        to: '2026-12-31',
      });
    });
  });

  describe('getProductRevenueRanking', () => {
    it('groupId가 같은 상품들을 하나의 groupKey 아래 묶고, 매출-원가로 마진을 계산한다', async () => {
      const qb = buildChainableQueryBuilder([
        {
          groupKey: 'product-a',
          revenue: '20000',
          cost: '8000',
          quantitySold: '4',
          orderCount: '3',
        },
      ]);
      orderItemRepository.createQueryBuilder.mockReturnValue(qb as never);
      productRepository.find.mockResolvedValue([
        { id: 'product-a', name: '양파(구)', isActive: false, groupId: null } as Product,
        { id: 'product-b', name: '햇양파', isActive: true, groupId: 'product-a' } as Product,
      ]);

      const result = await service.getProductRevenueRanking();

      expect(result).toEqual([
        {
          groupKey: 'product-a',
          revenue: 20000,
          cost: 8000,
          profit: 12000,
          quantitySold: 4,
          orderCount: 3,
          products: [
            { id: 'product-a', name: '양파(구)', isActive: false },
            { id: 'product-b', name: '햇양파', isActive: true },
          ],
        },
      ]);
    });

    it('집계 결과가 없으면 상품 조회 없이 빈 배열을 반환한다', async () => {
      const qb = buildChainableQueryBuilder([]);
      orderItemRepository.createQueryBuilder.mockReturnValue(qb as never);

      const result = await service.getProductRevenueRanking();

      expect(result).toEqual([]);
      expect(productRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('getCategoryRevenueRanking', () => {
    it('카테고리별로 매출-원가를 집계해 마진을 계산한다', async () => {
      const qb = buildChainableQueryBuilder([
        { category: '과일', revenue: '30000', cost: '12000', quantitySold: '6', orderCount: '4' },
        { category: '채소', revenue: '10000', cost: '4000', quantitySold: '2', orderCount: '1' },
      ]);
      orderItemRepository.createQueryBuilder.mockReturnValue(qb as never);

      const result = await service.getCategoryRevenueRanking();

      expect(result).toEqual([
        {
          category: '과일',
          revenue: 30000,
          cost: 12000,
          profit: 18000,
          quantitySold: 6,
          orderCount: 4,
        },
        {
          category: '채소',
          revenue: 10000,
          cost: 4000,
          profit: 6000,
          quantitySold: 2,
          orderCount: 1,
        },
      ]);
    });
  });

  describe('getProductGroupDetail', () => {
    it('그룹에 속한 상품이 없으면 빈 상세 정보를 반환하고 집계 쿼리를 실행하지 않는다', async () => {
      productRepository.find.mockResolvedValue([]);

      const result = await service.getProductGroupDetail('missing-group', {
        granularity: AnalyticsGranularity.DAY,
      } as RevenueQueryDto);

      expect(result).toEqual({
        groupKey: 'missing-group',
        products: [],
        timeline: [],
        transactions: [],
        transactionsHasMore: false,
      });
      expect(orderItemRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('from/to가 주어지면 타임라인/거래내역 쿼리에도 결제확인 시각 범위를 적용한다', async () => {
      productRepository.find.mockResolvedValue([
        { id: 'product-a', name: '사과', isActive: true, groupId: null } as Product,
      ]);
      const qb = buildChainableQueryBuilder([]);
      orderItemRepository.createQueryBuilder.mockReturnValue(qb as never);

      await service.getProductGroupDetail('product-a', {
        granularity: AnalyticsGranularity.DAY,
        from: '2026-01-01',
        to: '2026-12-31',
      } as RevenueQueryDto);

      expect(qb.andWhere).toHaveBeenCalledWith('payment.confirmedAt >= :from', {
        from: '2026-01-01',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('payment.confirmedAt <= :to', {
        to: '2026-12-31',
      });
    });

    it('거래내역이 요청한 개수보다 많으면 그만큼만 자르고 transactionsHasMore를 true로 표시한다', async () => {
      // 예전엔 100건으로 고정해서 더 있는지조차 알 수 없었습니다. limit+1개를 가져와
      // 실제로 더 있는지 판단하고, 화면에는 요청한 개수만 넘깁니다.
      productRepository.find.mockResolvedValue([
        { id: 'product-a', name: '사과', isActive: true, groupId: null } as Product,
      ]);
      const timelineQb = buildChainableQueryBuilder([]);
      const buildTxRow = (index: number): Record<string, unknown> => ({
        orderId: `order-${index}`,
        orderNumber: `ORD-${index}`,
        productName: '사과',
        optionName: null,
        unitPrice: '1000',
        quantity: '1',
        confirmedAt: null,
      });
      const transactionQb = buildChainableQueryBuilder([
        buildTxRow(1),
        buildTxRow(2),
        buildTxRow(3),
      ]);
      orderItemRepository.createQueryBuilder
        .mockReturnValueOnce(timelineQb as never)
        .mockReturnValueOnce(transactionQb as never);

      const result = await service.getProductGroupDetail('product-a', {
        granularity: AnalyticsGranularity.DAY,
        transactionsLimit: 2,
      } as RevenueQueryDto);

      expect(transactionQb.limit).toHaveBeenCalledWith(3);
      expect(result.transactions).toHaveLength(2);
      expect(result.transactionsHasMore).toBe(true);
    });

    it('transactionsLimit을 지정하지 않으면 기본값 100을 쓴다', async () => {
      productRepository.find.mockResolvedValue([
        { id: 'product-a', name: '사과', isActive: true, groupId: null } as Product,
      ]);
      const timelineQb = buildChainableQueryBuilder([]);
      const transactionQb = buildChainableQueryBuilder([]);
      orderItemRepository.createQueryBuilder
        .mockReturnValueOnce(timelineQb as never)
        .mockReturnValueOnce(transactionQb as never);

      const result = await service.getProductGroupDetail('product-a', {
        granularity: AnalyticsGranularity.DAY,
      } as RevenueQueryDto);

      expect(transactionQb.limit).toHaveBeenCalledWith(101);
      expect(result.transactionsHasMore).toBe(false);
    });
  });
});
