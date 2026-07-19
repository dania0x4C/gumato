import { IsEnum } from 'class-validator';
import { CancelOrderDto } from './cancel-order.dto';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

// 고객 본인 취소(CancelOrderDto)와 달리, 관리자 취소는 분류를 항상 명시적으로 받습니다.
// 취소 원인 분류가 실제로 쌓이려면 관리자가 매번 빠짐없이 골라야 하기 때문입니다.
export class AdminCancelOrderDto extends CancelOrderDto {
  @IsEnum(CancellationReasonCategory, { message: '취소 사유 분류를 선택해주세요.' })
  declare reasonCategory: CancellationReasonCategory;
}
