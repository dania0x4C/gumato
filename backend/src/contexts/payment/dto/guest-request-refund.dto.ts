import { IntersectionType } from '@nestjs/mapped-types';
import { RequestRefundDto } from './request-refund.dto';
import { GuestOrderIdentityDto } from './guest-order-identity.dto';

export class GuestRequestRefundDto extends IntersectionType(
  RequestRefundDto,
  GuestOrderIdentityDto,
) {}
