import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';
import { MAX_ORDER_QUANTITY } from '../../product/dto/product-response.dto';

export class CreateOrderItemDto {
  @IsString({ message: '상품 정보가 올바르지 않습니다.' })
  productId: string;

  @IsOptional()
  @IsString({ message: '옵션 정보가 올바르지 않습니다.' })
  productOptionId?: string;

  @IsInt({ message: '수량은 정수여야 합니다.' })
  @Min(1, { message: '수량은 1개 이상이어야 합니다.' })
  // 상품 응답의 maxOrderQuantity(product-response.dto.ts)와 같은 상한을 서버에서도
  // 강제합니다. 이 검증이 없으면 프론트의 99개 표시는 눈속임일 뿐, 재고만 충분하면
  // 얼마든지 큰 수량으로 주문을 만들 수 있었습니다.
  @Max(MAX_ORDER_QUANTITY, { message: `수량은 ${MAX_ORDER_QUANTITY}개 이하여야 합니다.` })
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

  // 특히 비회원 주문에서 의미가 큽니다. 지금까지 비회원 주문은 이메일을 받지 않아,
  // 주문 완료 화면을 놓치거나 SMS가 실패하면 스스로 주문을 다시 찾을 방법이
  // 없었습니다. 선택 입력이라 안 남겨도 주문 자체는 그대로 진행됩니다.
  @IsOptional()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  recipientEmail?: string;

  @IsOptional()
  @IsString()
  couponCode?: string;
}
