import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';

export class CreateOrderItemDto {
  @IsString({ message: '상품 정보가 올바르지 않습니다.' })
  productId: string;

  @IsOptional()
  @IsString({ message: '옵션 정보가 올바르지 않습니다.' })
  productOptionId?: string;

  @IsInt({ message: '수량은 정수여야 합니다.' })
  @Min(1, { message: '수량은 1개 이상이어야 합니다.' })
  quantity: number;
}

export class CreateOrderDto {
  @IsArray({ message: '주문할 상품을 선택해주세요.' })
  @ArrayMinSize(1, { message: '주문할 상품을 선택해주세요.' })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @IsString()
  @IsNotEmpty({ message: '받는 분 이름을 입력해주세요.' })
  recipientName: string;

  @IsString()
  @IsNotEmpty({ message: '연락처를 입력해주세요.' })
  @Matches(KOREAN_PHONE_PATTERN, {
    message: '올바른 전화번호 형식이 아닙니다. (예: 010-1234-5678)',
  })
  recipientPhone: string;

  @IsString()
  @IsNotEmpty({ message: '배송지 주소를 입력해주세요.' })
  shippingAddress: string;

  @IsOptional()
  @IsString()
  couponCode?: string;
}
