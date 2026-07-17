import { StockMovement } from '../domain/stock-movement.entity';

export interface StockMovementResponseDto {
  id: string;
  productName: string;
  optionName: string | null;
  reason: string;
  quantityChange: number;
  stockAfter: number;
  orderId: string | null;
  actorEmail: string | null;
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
  createdAt: movement.createdAt,
});
