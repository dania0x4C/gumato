import { IsEnum, IsOptional } from 'class-validator';
import { IsLimitNumber, IsPageNumber } from '../../../core/validators/pagination-query.decorators';
import { InquiryStatus } from './inquiry-status.enum';

export class AdminInquiryQueryDto {
  @IsPageNumber()
  page: number = 1;

  @IsLimitNumber()
  limit: number = 20;

  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;
}
