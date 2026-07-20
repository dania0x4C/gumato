import { IsEnum, IsOptional, IsString } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';
import { OrderStatus } from '../domain/order-status.enum';
import { AdminOrderSortBy } from './admin-order-sort-by.enum';

export class AdminOrderQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 20;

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
