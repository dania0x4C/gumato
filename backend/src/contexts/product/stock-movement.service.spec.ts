import { Repository } from 'typeorm';
import { StockMovementService } from './stock-movement.service';
import { StockMovement, StockMovementReason } from './domain/stock-movement.entity';

describe('StockMovementService', () => {
  let stockMovementRepository: jest.Mocked<
    Pick<Repository<StockMovement>, 'find' | 'create' | 'save'>
  >;
  let service: StockMovementService;

  beforeEach(() => {
    stockMovementRepository = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockResolvedValue(undefined),
    };
    service = new StockMovementService(
      stockMovementRepository as unknown as Repository<StockMovement>,
    );
  });

  describe('findByProduct', () => {
    it('요청한 개수만큼만 반환하고, 더 없으면 hasMore는 false다', async () => {
      const movements = [{ id: 'm1' }, { id: 'm2' }] as StockMovement[];
      stockMovementRepository.find.mockResolvedValue(movements);

      const result = await service.findByProduct('product-1', 50);

      expect(stockMovementRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ take: 51 }),
      );
      expect(result).toEqual({ items: movements, hasMore: false });
    });

    it('limit보다 많이 쌓여있으면 limit개만 자르고 hasMore를 true로 표시한다', async () => {
      // 예전엔 200개로 조용히 잘려서 더 있는지조차 알 수 없었습니다. limit+1개를
      // 가져와 실제로 더 있는지 판단합니다.
      const movements = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }] as StockMovement[];
      stockMovementRepository.find.mockResolvedValue(movements);

      const result = await service.findByProduct('product-1', 2);

      expect(result.items).toEqual([{ id: 'm1' }, { id: 'm2' }]);
      expect(result.hasMore).toBe(true);
    });
  });

  describe('record', () => {
    it('입력값으로 재고 이력을 생성하고 저장한다', async () => {
      await service.record({
        productId: 'product-1',
        reason: StockMovementReason.ORDER_SALE,
        quantityChange: -1,
        stockAfter: 9,
        orderId: 'order-1',
      });

      expect(stockMovementRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: StockMovementReason.ORDER_SALE,
          quantityChange: -1,
          stockAfter: 9,
          orderId: 'order-1',
        }),
      );
    });
  });
});
