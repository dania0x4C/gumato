import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateProductOptionDto } from './create-product-option.dto';

export class UpdateProductOptionDto extends PartialType(CreateProductOptionDto) {
  @IsOptional()
  @IsBoolean({ message: '판매 상태 값이 올바르지 않습니다.' })
  isActive?: boolean;
}
