import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export enum AnalyticsGranularity {
  DAY = 'day',
  MONTH = 'month',
  YEAR = 'year',
}

export class RevenueQueryDto {
  @IsOptional()
  @IsEnum(AnalyticsGranularity, { message: 'granularity는 day/month/year 중 하나여야 합니다.' })
  granularity: AnalyticsGranularity = AnalyticsGranularity.DAY;

  @IsOptional()
  @IsDateString({}, { message: 'from은 날짜 형식(YYYY-MM-DD)이어야 합니다.' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'to는 날짜 형식(YYYY-MM-DD)이어야 합니다.' })
  to?: string;

  // 상품 그룹 상세의 "최근 거래 내역" 조회 전용입니다. "더 보기"를 누를 때마다
  // 커지는 누적 개수라 일반 페이지 크기보다 넉넉한 상한을 둡니다.
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '개수는 정수여야 합니다.' })
  @Min(1, { message: '개수는 1 이상이어야 합니다.' })
  @Max(1000, { message: '한 번에 최대 1000개까지 조회할 수 있습니다.' })
  transactionsLimit?: number;
}
