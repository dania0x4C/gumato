import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { PaymentMethod } from '../domain/payment-method.enum';

export class InitiatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '주문 정보가 올바르지 않습니다.' })
  orderId: string;

  // 수동 무통장입금(BANK_TRANSFER)일 때만 필수입니다(PaymentService에서 검증). 가상계좌는
  // 토스가 발급한 계좌로 입금하면 자동 확인되므로 입금자명을 따로 받지 않습니다.
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(30, { message: '입금자명은 30자 이하로 입력해주세요.' })
  depositorName?: string;

  // 생략 시 가상계좌(VIRTUAL_ACCOUNT)로 처리됩니다.
  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
