import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateProductDto } from './create-product.dto';

// 재고(stock)는 여기서 바꿀 수 없습니다. 동시 주문과 충돌하지 않도록 재고 조정 API
// (POST /api/admin/products/:id/stock-adjustments)로 변동량만 받습니다.
export class UpdateProductDto extends PartialType(OmitType(CreateProductDto, ['stock'] as const)) {
  @IsOptional()
  @IsBoolean({ message: '판매 상태 값이 올바르지 않습니다.' })
  isActive?: boolean;
}
