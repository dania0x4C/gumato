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
      }),
    );
  }

  async findByProduct(productId: string): Promise<StockMovement[]> {
    return this.stockMovementRepository.find({
      where: { product: { id: productId } },
      order: { createdAt: 'DESC' },
      take: 200,
    });
  }
}
