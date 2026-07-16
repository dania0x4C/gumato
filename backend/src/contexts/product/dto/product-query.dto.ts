import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class ProductQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '페이지는 정수여야 합니다.' })
  @Min(1, { message: '페이지는 1 이상이어야 합니다.' })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '개수는 정수여야 합니다.' })
  @Min(1, { message: '개수는 1 이상이어야 합니다.' })
  @Max(100, { message: '한 번에 최대 100개까지 조회할 수 있습니다.' })
  limit: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  category?: string;
}
