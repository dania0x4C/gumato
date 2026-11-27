import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { PaymentMethod } from '../domain/payment-method.enum';
import { GuestOrderIdentityDto } from './guest-order-identity.dto';

export class GuestInitiatePaymentDto extends GuestOrderIdentityDto {
  // 수동 무통장입금(BANK_TRANSFER)일 때만 필수입니다.
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(30, { message: '입금자명은 30자 이하로 입력해주세요.' })
  depositorName?: string;

  @IsOptional()
  @IsEnum(PaymentMethod, { message: '지원하지 않는 결제 수단입니다.' })
  method?: PaymentMethod;
}
