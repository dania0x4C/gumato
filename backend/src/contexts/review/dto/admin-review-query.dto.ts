import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';

export class AdminReviewQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 50;
}
