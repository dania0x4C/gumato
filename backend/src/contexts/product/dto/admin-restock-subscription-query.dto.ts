import { IsEnum, IsOptional, IsString } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';
import { AdminRestockSubscriptionStatus } from './admin-restock-subscription-status.enum';

export class AdminRestockSubscriptionQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 20;

  // 상품명으로 좁혀봅니다(신청이 많아지면 특정 상품 것만 보고 싶을 때).
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(AdminRestockSubscriptionStatus)
  status?: AdminRestockSubscriptionStatus;
}
