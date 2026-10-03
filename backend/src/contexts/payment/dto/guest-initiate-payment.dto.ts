import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { PaymentMethod } from '../domain/payment-method.enum';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';

export class GuestInitiatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '주문번호를 입력해주세요.' })
  orderNumber: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: '연락처를 입력해주세요.' })
  @Matches(KOREAN_PHONE_PATTERN, {
    message: '올바른 전화번호 형식이 아닙니다. (예: 010-1234-5678)',
  })
  recipientPhone: string;

  // 무통장입금일 때만 필수입니다(PaymentService에서 결제수단별로 검증). 카드 등 PG를
  // 거치는 결제수단은 입금자명 개념이 없어 생략할 수 있습니다.
  // 공백만 입력한 입금자명이 "입력됨"으로 통과하지 않도록 앞뒤 공백을 제거합니다(빈 값이
  // 되면 PaymentService의 무통장입금 필수 검증에 걸립니다).
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(30, { message: '입금자명은 30자 이하로 입력해주세요.' })
  depositorName?: string;

  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
