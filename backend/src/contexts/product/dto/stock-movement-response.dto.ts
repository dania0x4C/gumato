import { StockMovement } from '../domain/stock-movement.entity';

export interface StockMovementListResponseDto {
  items: StockMovementResponseDto[];
  // 상한(예: 1000개)에 걸려 더 있는데도 안 보여주는 상황인지 화면에서 알 수 있도록,
  // 하드컷으로 조용히 잘리지 않고 "더 보기"를 제공할 수 있게 합니다.
  hasMore: boolean;
}

export interface StockMovementResponseDto {
  id: string;
  productName: string;
  optionName: string | null;
  reason: string;
  quantityChange: number;
  stockAfter: number;
  orderId: string | null;
  actorEmail: string | null;
  memo: string | null;
  createdAt: Date;
}

export const toStockMovementResponseDto = (movement: StockMovement): StockMovementResponseDto => ({
  id: movement.id,
  productName: movement.product.name,
  optionName: movement.productOption?.name ?? null,
  reason: movement.reason,
  quantityChange: movement.quantityChange,
  stockAfter: movement.stockAfter,
  orderId: movement.orderId,
  actorEmail: movement.actorEmail,
  memo: movement.memo,
  createdAt: movement.createdAt,
});
