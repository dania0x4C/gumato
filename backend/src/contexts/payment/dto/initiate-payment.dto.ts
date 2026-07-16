import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PaymentMethod } from '../domain/payment-method.enum';

export class InitiatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '주문 정보가 올바르지 않습니다.' })
  orderId: string;

  @IsString()
  @IsNotEmpty({ message: '입금자명을 입력해주세요.' })
  depositorName: string;

  // 생략 시 무통장입금(BANK_TRANSFER)으로 처리됩니다. 카드/토스/카카오페이는 준비 중입니다.
  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
