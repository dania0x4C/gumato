import { Type } from 'class-transformer';
import { IsOptional, IsString, ValidateNested } from 'class-validator';
import { IntersectionType } from '@nestjs/mapped-types';
import { CancelOrderDto } from '../../order/dto/cancel-order.dto';
import { AdminCancelOrderDto } from '../../order/dto/admin-cancel-order.dto';
import { RefundAccountDto } from './refund-account.dto';
import { GuestOrderIdentityDto } from './guest-order-identity.dto';

// 결제가 끝난 주문을 취소하면 바로 환불됩니다. 가상계좌로 입금한 주문은 돌려받을 계좌가
// 필요해 함께 받습니다(카드는 결제한 카드로 자동 환불되어 필요 없음).
export class CustomerCancelOrderDto extends CancelOrderDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => RefundAccountDto)
  refundAccount?: RefundAccountDto;
}

export class GuestCancelOrderDto extends IntersectionType(
  CustomerCancelOrderDto,
  GuestOrderIdentityDto,
) {}

export class AdminCancelOrderWithRefundDto extends AdminCancelOrderDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => RefundAccountDto)
  refundReceiveAccount?: RefundAccountDto;

  // 수동 무통장입금 주문 환불 시 실제로 돈을 보낸 계좌(자유 텍스트)입니다.
  @IsOptional()
  @IsString()
  refundAccount?: string;
}
