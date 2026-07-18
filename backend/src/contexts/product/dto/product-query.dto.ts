import { IsOptional, IsString } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';

export class ProductQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  category?: string;
}
