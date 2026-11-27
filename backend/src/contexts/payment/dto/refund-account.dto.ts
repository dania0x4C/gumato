import { Transform } from 'class-transformer';
import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { BANK_CODES } from '../domain/bank-codes';

// 가상계좌는 PG가 결제수단으로 자동 환불할 수 없어, 고객이 돌려받을 계좌를 받아 나이스페이
// 취소 API(refundAccount/refundBankCode/refundHolder)로 넘깁니다. 계좌·예금주 일치 여부는
// 결제사가 환불 이체 때 확인합니다.
export class RefundAccountDto {
  @IsIn(BANK_CODES, { message: '환불받을 은행을 선택해주세요.' })
  bankCode: string;

  // 하이픈/공백을 섞어 입력해도 되도록 숫자만 남깁니다.
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[^0-9]/g, '') : value))
  @IsString()
  // 나이스페이 환불계좌 필드는 최대 16자리입니다.
  @Matches(/^\d{8,16}$/, { message: '계좌번호를 숫자로 정확히 입력해주세요.' })
  accountNumber: string;

  @Trim()
  @IsString()
  @MinLength(1, { message: '예금주명을 입력해주세요.' })
  // 나이스페이 환불 예금주 필드가 10자까지라 그보다 길면 결제사가 거절합니다.
  @MaxLength(10, { message: '예금주명은 10자 이하로 입력해주세요.' })
  holderName: string;
}
