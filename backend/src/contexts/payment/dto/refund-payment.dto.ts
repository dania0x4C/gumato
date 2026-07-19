import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export class RefundPaymentDto {
  @IsString({ message: '환불 사유를 입력해주세요.' })
  @MinLength(2, { message: '환불 사유는 2자 이상 입력해주세요.' })
  reason: string;

  // 환불은 항상 관리자가 처리하므로 분류를 명시적으로 받습니다.
  @IsEnum(CancellationReasonCategory, { message: '환불 사유 분류를 선택해주세요.' })
  reasonCategory: CancellationReasonCategory;

  // 무통장입금 환불 시 실제로 돈을 보낸 계좌를 남겨두기 위한 값입니다(선택).
  // 카드 결제는 PG가 자동으로 처리하므로 의미가 없습니다.
  @IsOptional()
  @IsString()
  refundAccount?: string;
}
