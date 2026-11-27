import { Type } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { RefundAccountDto } from './refund-account.dto';

export class RequestRefundDto {
  @IsString({ message: '환불 요청 사유를 입력해주세요.' })
  @MinLength(2, { message: '환불 요청 사유는 2자 이상 입력해주세요.' })
  reason: string;

  // 발송 후에는 서비스 정책상 파손/불량(DAMAGED_OR_DEFECTIVE), 오배송(WRONG_ITEM_SHIPPED)만
  // 허용됩니다. 실제 제한은 PaymentService.requestRefund()에서 검증합니다.
  @IsEnum(CancellationReasonCategory, { message: '환불 요청 사유 분류를 선택해주세요.' })
  reasonCategory: CancellationReasonCategory;

  // 가상계좌 결제는 돌려받을 계좌가 필요합니다(카드는 결제한 카드로 자동 환불).
  @IsOptional()
  @ValidateNested()
  @Type(() => RefundAccountDto)
  refundAccount?: RefundAccountDto;
}
