import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { PaymentMethod } from '../domain/payment-method.enum';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';

export class GuestInitiatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '주문번호를 입력해주세요.' })
  orderNumber: string;

  @IsString()
  @IsNotEmpty({ message: '연락처를 입력해주세요.' })
  @Matches(KOREAN_PHONE_PATTERN, {
    message: '올바른 전화번호 형식이 아닙니다. (예: 010-1234-5678)',
  })
  recipientPhone: string;

  @IsString()
  @IsNotEmpty({ message: '입금자명을 입력해주세요.' })
  depositorName: string;

  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
