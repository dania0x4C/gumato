import { IsString, MinLength } from 'class-validator';

export class RefundPaymentDto {
  @IsString({ message: '환불 사유를 입력해주세요.' })
  @MinLength(2, { message: '환불 사유는 2자 이상 입력해주세요.' })
  reason: string;
}
