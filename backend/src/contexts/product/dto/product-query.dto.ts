import { IsEnum, IsOptional, IsString } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';
import { ProductSortOption } from './product-sort-option.enum';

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

  @IsOptional()
  @IsEnum(ProductSortOption)
  sort?: ProductSortOption;
}
