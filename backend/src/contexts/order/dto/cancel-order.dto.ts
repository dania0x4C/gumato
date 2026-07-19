import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export class CancelOrderDto {
  @IsString({ message: '취소 사유를 입력해주세요.' })
  @MinLength(2, { message: '취소 사유는 2자 이상 입력해주세요.' })
  reason: string;

  // 고객 본인 취소는 선택값입니다(생략 시 서비스 레이어가 CUSTOMER_CHANGE_OF_MIND로
  // 채웁니다 — 본인이 취소하는 것 자체가 그 의미이므로). 관리자 취소 화면은 항상
  // 명시적으로 선택하게 해서 실제로 값이 채워지도록 합니다.
  @IsOptional()
  @IsEnum(CancellationReasonCategory, { message: '취소 사유 분류가 올바르지 않습니다.' })
  reasonCategory?: CancellationReasonCategory;
}
