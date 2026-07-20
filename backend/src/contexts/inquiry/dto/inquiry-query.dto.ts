import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';

export class InquiryQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 20;
}
