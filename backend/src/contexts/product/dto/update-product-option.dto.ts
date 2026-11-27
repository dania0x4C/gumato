import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateProductOptionDto } from './create-product-option.dto';

// 재고(stock)는 여기서 바꿀 수 없습니다(UpdateProductDto와 같은 이유).
export class UpdateProductOptionDto extends PartialType(
  OmitType(CreateProductOptionDto, ['stock'] as const),
) {
  @IsOptional()
  @IsBoolean({ message: '판매 상태 값이 올바르지 않습니다.' })
  isActive?: boolean;
}
