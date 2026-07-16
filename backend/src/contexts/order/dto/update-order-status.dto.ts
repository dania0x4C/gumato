import { IsEnum } from 'class-validator';
import { OrderStatus } from '../domain/order-status.enum';

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus, { message: '올바르지 않은 주문 상태입니다.' })
  status: OrderStatus;
}
