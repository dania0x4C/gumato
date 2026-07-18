import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// 목록 조회 DTO마다 반복되던 page/limit 검증 규칙을 한 곳으로 모읍니다.
// (상품 공개/관리자 목록 등 페이지네이션이 필요한 모든 쿼리 DTO에서 재사용)
export const IsPageNumber = (): PropertyDecorator =>
  applyDecorators(
    IsOptional(),
    Type(() => Number),
    IsInt({ message: '페이지는 정수여야 합니다.' }),
    Min(1, { message: '페이지는 1 이상이어야 합니다.' }),
  );

export const IsLimitNumber = (): PropertyDecorator =>
  applyDecorators(
    IsOptional(),
    Type(() => Number),
    IsInt({ message: '개수는 정수여야 합니다.' }),
    Min(1, { message: '개수는 1 이상이어야 합니다.' }),
    Max(100, { message: '한 번에 최대 100개까지 조회할 수 있습니다.' }),
  );
