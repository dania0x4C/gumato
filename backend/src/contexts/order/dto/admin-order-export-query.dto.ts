import { IsEnum, IsOptional, IsString } from 'class-validator';
import { OrderStatus } from '../domain/order-status.enum';
import { AdminOrderSortBy } from './admin-order-sort-by.enum';

// 엑셀 내보내기는 화면 페이지네이션과 무관하게 현재 조건에 맞는 주문 전체를 대상으로
// 하므로 page/limit이 없습니다.
export class AdminOrderExportQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @IsOptional()
  @IsEnum(AdminOrderSortBy)
  sortBy?: AdminOrderSortBy;
}
