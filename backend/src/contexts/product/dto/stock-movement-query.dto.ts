import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class StockMovementQueryDto {
  // "더 보기"를 누를 때마다 커지는 누적 개수라 일반 페이지 크기(최대 100)보다
  // 넉넉한 상한을 둡니다.
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '개수는 정수여야 합니다.' })
  @Min(1, { message: '개수는 1 이상이어야 합니다.' })
  @Max(1000, { message: '한 번에 최대 1000개까지 조회할 수 있습니다.' })
  limit?: number;
}
