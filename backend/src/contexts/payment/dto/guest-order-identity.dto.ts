import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { KOREAN_PHONE_PATTERN } from '../../../core/validators/korean-phone.pattern';

// 비회원은 주문번호+연락처로 본인 확인을 합니다(비회원 주문조회와 동일).
export class GuestOrderIdentityDto {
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
