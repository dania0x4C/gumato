import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  Equals,
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';
import { NormalizeEmail, Trim } from '../../../core/validators/string-normalizers';
import { IsShippingAddress } from '../../../core/validators/shipping-address';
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

  // 공백만 입력한 값이 @IsNotEmpty를 통과하지 않도록 먼저 앞뒤 공백을 제거합니다.
  // 길이 상한은 DB 컬럼(varchar 255)을 넘겨 500이 나는 것을 막고 실제 이름 길이에 맞춥니다.
  @Trim()
  @IsString()
  @IsNotEmpty({ message: '받는 분 이름을 입력해주세요.' })
  @MaxLength(30, { message: '받는 분 이름은 30자 이하로 입력해주세요.' })
  recipientName: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: '연락처를 입력해주세요.' })
  @Matches(KOREAN_PHONE_PATTERN, {
    message: '올바른 전화번호 형식이 아닙니다. (예: 010-1234-5678)',
  })
  recipientPhone: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: '배송지 주소를 입력해주세요.' })
  @MaxLength(255, { message: '배송지 주소가 너무 깁니다. 상세주소를 줄여주세요.' })
  @IsShippingAddress()
  shippingAddress: string;

  // 기사님께 전달할 배송 메시지(선택)입니다. 공백만 입력하면 Trim 후 빈 문자열이 되어
  // 저장하지 않습니다(서비스에서 null로 정규화).
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100, { message: '배송 메시지는 100자 이하로 입력해주세요.' })
  deliveryMessage?: string;

  // 특히 비회원 주문에서 의미가 큽니다. 지금까지 비회원 주문은 이메일을 받지 않아,
  // 주문 완료 화면을 놓치거나 SMS가 실패하면 스스로 주문을 다시 찾을 방법이
  // 없었습니다. 선택 입력이라 안 남겨도 주문 자체는 그대로 진행됩니다.
  @IsOptional()
  @NormalizeEmail()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254, { message: '이메일이 너무 깁니다.' })
  recipientEmail?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50, { message: '쿠폰 코드가 올바르지 않습니다.' })
  couponCode?: string;

  // 신선식품 청약철회 제한(환불정책) 동의입니다. 화면의 체크박스만으로는 API를 직접
  // 호출하는 경우를 막을 수 없어, 서버도 동의가 명시된 주문만 받습니다.
  @Equals(true, { message: '환불정책(청약철회 제한 안내)에 동의해주세요.' })
  agreedToRefundPolicy: boolean;
}
