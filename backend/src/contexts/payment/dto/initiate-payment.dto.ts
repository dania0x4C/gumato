import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PaymentMethod } from '../domain/payment-method.enum';

export class InitiatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '주문 정보가 올바르지 않습니다.' })
  orderId: string;

  // 무통장입금일 때만 필수입니다(PaymentService에서 결제수단별로 검증). 카드 등 PG를
  // 거치는 결제수단은 입금자명 개념이 없어 생략할 수 있습니다.
  @IsOptional()
  @IsString()
  depositorName?: string;

  // 생략 시 무통장입금(BANK_TRANSFER)으로 처리됩니다. 카드/토스/카카오페이는 준비 중입니다.
  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
