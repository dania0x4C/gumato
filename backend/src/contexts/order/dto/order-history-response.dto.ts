import { OrderStatusHistory } from '../domain/order-status-history.entity';
import { OrderStatus } from '../domain/order-status.enum';

export interface OrderHistoryResponseDto {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  reason: string | null;
  changedByEmail: string | null;
  createdAt: Date;
}

export const toOrderHistoryResponseDto = (
  history: OrderStatusHistory,
): OrderHistoryResponseDto => ({
  fromStatus: history.fromStatus,
  toStatus: history.toStatus,
  reason: history.reason,
  changedByEmail: history.changedByEmail,
  createdAt: history.createdAt,
});
