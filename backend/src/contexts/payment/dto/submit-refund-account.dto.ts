import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { IntersectionType } from '@nestjs/mapped-types';
import { RefundAccountDto } from './refund-account.dto';
import { GuestOrderIdentityDto } from './guest-order-identity.dto';

// 취소된 주문에 들어온 가상계좌 입금을 돌려받을 계좌입니다.
export class SubmitRefundAccountDto {
  @ValidateNested()
  @Type(() => RefundAccountDto)
  refundAccount: RefundAccountDto;
}

export class GuestSubmitRefundAccountDto extends IntersectionType(
  SubmitRefundAccountDto,
  GuestOrderIdentityDto,
) {}
