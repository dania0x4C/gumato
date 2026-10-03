import { DataSource, EntityManager } from 'typeorm';
import { ProductSalesStatsService } from './product-sales-stats.service';

describe('ProductSalesStatsService', () => {
  let manager: { query: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: ProductSalesStatsService;

  beforeEach(() => {
    manager = { query: jest.fn().mockResolvedValue(undefined) };
    dataSource = {
      transaction: jest
        .fn()
        .mockImplementation((run: (m: EntityManager) => Promise<unknown>) =>
          run(manager as unknown as EntityManager),
        ),
    };
    service = new ProductSalesStatsService(dataSource as unknown as DataSource);
  });

  it('한 트랜잭션 안에서 기존 집계를 지우고 결제 확인 주문 기준으로 다시 채운다', async () => {
    await service.refresh();

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(manager.query).toHaveBeenNthCalledWith(1, 'DELETE FROM product_sales_stats');
    expect(manager.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO product_sales_stats'),
      ['CONFIRMED'],
    );
  });

  it('주기 갱신이 실패해도 예외를 던지지 않는다(스케줄러/기동을 막지 않음)', async () => {
    dataSource.transaction.mockRejectedValue(new Error('db down'));

    await expect(service.handleRefresh()).resolves.toBeUndefined();
  });
});
