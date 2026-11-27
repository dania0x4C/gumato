import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { RefundAccountDto } from './refund-account.dto';

export class RefundPaymentDto {
  @IsString({ message: '환불 사유를 입력해주세요.' })
  @MinLength(2, { message: '환불 사유는 2자 이상 입력해주세요.' })
  reason: string;

  // 환불은 항상 관리자가 처리하므로 분류를 명시적으로 받습니다.
  @IsEnum(CancellationReasonCategory, { message: '환불 사유 분류를 선택해주세요.' })
  reasonCategory: CancellationReasonCategory;

  // 생략하면 남은 금액 전액을 환불합니다. 일부 상품만 환불할 때 금액을 직접 입력합니다.
  @IsOptional()
  @IsInt({ message: '환불 금액은 정수로 입력해주세요.' })
  @Min(1, { message: '환불 금액은 1원 이상이어야 합니다.' })
  amount?: number;

  // 가상계좌 환불계좌입니다. 생략하면 고객이 환불 요청 때 입력한 계좌를 씁니다.
  @IsOptional()
  @ValidateNested()
  @Type(() => RefundAccountDto)
  refundReceiveAccount?: RefundAccountDto;

  // 수동 무통장입금 환불 시 관리자가 실제로 돈을 보낸 계좌(자유 텍스트)입니다.
  @IsOptional()
  @IsString()
  refundAccount?: string;
}
