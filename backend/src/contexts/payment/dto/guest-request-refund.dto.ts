import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { RequestRefundDto } from './request-refund.dto';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';

export class GuestRequestRefundDto extends RequestRefundDto {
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
}
