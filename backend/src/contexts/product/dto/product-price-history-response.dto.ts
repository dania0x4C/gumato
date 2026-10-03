import { ProductPriceHistory } from '../domain/product-price-history.entity';

export interface ProductPriceHistoryListResponseDto {
  items: ProductPriceHistoryResponseDto[];
  // 상한에 걸려 더 있는데도 안 보여주는 상황인지 화면에서 알 수 있도록, 하드컷으로
  // 조용히 잘리지 않고 "더 보기"를 제공할 수 있게 합니다.
  hasMore: boolean;
}

export interface ProductPriceHistoryResponseDto {
  id: string;
  productName: string;
  oldPrice: number;
  newPrice: number;
  oldCostPrice: number;
  newCostPrice: number;
  actorEmail: string;
  createdAt: Date;
}

export const toProductPriceHistoryResponseDto = (
  history: ProductPriceHistory,
): ProductPriceHistoryResponseDto => ({
  id: history.id,
  productName: history.product.name,
  oldPrice: Number(history.oldPrice),
  newPrice: Number(history.newPrice),
  oldCostPrice: Number(history.oldCostPrice),
  newCostPrice: Number(history.newCostPrice),
  actorEmail: history.actorEmail,
  createdAt: history.createdAt,
});
