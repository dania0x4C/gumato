import { IsOptional, IsString } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';

export class AdminProductQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 50;

  @IsOptional()
  @IsString()
  search?: string;
}
