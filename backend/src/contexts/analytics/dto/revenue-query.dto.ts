import { IsDateString, IsEnum, IsOptional } from 'class-validator';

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
}
