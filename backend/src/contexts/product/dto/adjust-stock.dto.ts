import { IsIn, IsInt, IsOptional, IsString, MaxLength, NotEquals } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';
import { ADJUSTMENT_REASON_DIRECTION, StockMovementReason } from '../domain/stock-movement.entity';

// 재고를 "최종 수량"으로 덮어쓰면, 관리자가 화면을 보고 있던 사이에 들어온 주문 차감분이
// 사라집니다(10개를 보고 +5 의도로 15를 저장하는 사이 2개가 팔리면 2개가 증발). 그래서
// 변동량(+입고 / -폐기)으로만 받고, 서버가 잠금을 건 최신 재고에 더합니다.
export class AdjustStockDto {
  @IsInt({ message: '변동 수량은 정수로 입력해주세요.' })
  @NotEquals(0, { message: '변동 수량은 0이 아니어야 합니다.' })
  delta: number;

  @IsIn(Object.keys(ADJUSTMENT_REASON_DIRECTION), { message: '재고 조정 사유를 선택해주세요.' })
  reason: StockMovementReason;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200, { message: '메모는 200자 이하로 입력해주세요.' })
  memo?: string;
}
