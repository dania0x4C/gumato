import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductPriceHistory } from './domain/product-price-history.entity';

export interface RecordPriceChangeInput {
  productId: string;
  oldPrice: number;
  newPrice: number;
  oldCostPrice: number;
  newCostPrice: number;
  actorEmail: string;
}

@Injectable()
export class ProductPriceHistoryService {
  constructor(
    @InjectRepository(ProductPriceHistory)
    private readonly priceHistoryRepository: Repository<ProductPriceHistory>,
  ) {}

  async record(input: RecordPriceChangeInput): Promise<void> {
    await this.priceHistoryRepository.save(
      this.priceHistoryRepository.create({
        product: { id: input.productId } as never,
        oldPrice: input.oldPrice,
        newPrice: input.newPrice,
        oldCostPrice: input.oldCostPrice,
        newCostPrice: input.newCostPrice,
        actorEmail: input.actorEmail,
      }),
    );
  }

  // 재고 이력(findByProduct)과 동일하게, limit보다 1개 더 가져와서 "더 보기"가
  // 필요한지 판단합니다.
  async findByProduct(
    productId: string,
    limit: number,
  ): Promise<{ items: ProductPriceHistory[]; hasMore: boolean }> {
    const rows = await this.priceHistoryRepository.find({
      where: { product: { id: productId } },
      order: { createdAt: 'DESC' },
      take: limit + 1,
    });
    return { items: rows.slice(0, limit), hasMore: rows.length > limit };
  }
}
