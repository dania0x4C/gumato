import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { StockMovement, StockMovementReason } from './domain/stock-movement.entity';

export interface RecordStockMovementInput {
  productId: string;
  productOptionId?: string | null;
  reason: StockMovementReason;
  quantityChange: number;
  stockAfter: number;
  orderId?: string | null;
  actorEmail?: string | null;
  memo?: string | null;
}

@Injectable()
export class StockMovementService {
  constructor(
    @InjectRepository(StockMovement)
    private readonly stockMovementRepository: Repository<StockMovement>,
  ) {}

  // 주문 생성/취소는 트랜잭션 안에서 재고를 바꾸므로, 같은 트랜잭션의 manager를 받아
  // 이력도 함께 커밋되거나 함께 롤백되도록 합니다.
  async record(input: RecordStockMovementInput, manager?: EntityManager): Promise<void> {
    const repository = manager
      ? manager.getRepository(StockMovement)
      : this.stockMovementRepository;
    await repository.save(
      repository.create({
        product: { id: input.productId } as never,
        productOption: input.productOptionId ? ({ id: input.productOptionId } as never) : null,
        reason: input.reason,
        quantityChange: input.quantityChange,
        stockAfter: input.stockAfter,
        orderId: input.orderId ?? null,
        actorEmail: input.actorEmail ?? null,
        memo: input.memo ?? null,
      }),
    );
  }

  // 예전엔 200개로 조용히 잘려서, 회전이 빠른 상품은 오래된 이력을 볼 방법이 아예
  // 없었습니다. limit보다 1개 더 가져와서 "더 보기"가 필요한지 판단합니다.
  async findByProduct(
    productId: string,
    limit: number,
  ): Promise<{ items: StockMovement[]; hasMore: boolean }> {
    const rows = await this.stockMovementRepository.find({
      where: { product: { id: productId } },
      order: { createdAt: 'DESC' },
      take: limit + 1,
    });
    return { items: rows.slice(0, limit), hasMore: rows.length > limit };
  }
}
