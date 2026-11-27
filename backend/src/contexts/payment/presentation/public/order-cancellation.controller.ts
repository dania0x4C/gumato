import { Body, Controller, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CancelRefundStatus,
  OrderCancellationService,
} from '../../application/order-cancellation.service';
import {
  CustomerCancelOrderDto,
  GuestCancelOrderDto,
} from '../../dto/cancel-order-with-refund.dto';
import { OrderResponseDto, toOrderResponseDto } from '../../../order/dto/order-response.dto';
import { JwtAuthGuard } from '../../../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../../../core/guards/authenticated-user.interface';

export type CancelOrderResponseDto = OrderResponseDto & { refundStatus: CancelRefundStatus };

// 주문 취소는 결제 취소/환불과 함께 처리되어야 해서 결제 모듈에 둡니다(주문 모듈이 결제
// 모듈을 참조하면 순환 의존이 생김). 경로는 예전과 같습니다.
@Controller('api/orders')
export class OrderCancellationController {
  constructor(private readonly cancellationService: OrderCancellationService) {}

  @Patch(':id/cancel')
  @UseGuards(JwtAuthGuard)
  async cancel(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CustomerCancelOrderDto,
  ): Promise<CancelOrderResponseDto> {
    const { order, refundStatus } = await this.cancellationService.cancelForCustomer(
      currentUser.userId,
      id,
      { reason: dto.reason, reasonCategory: dto.reasonCategory, refundAccount: dto.refundAccount },
    );
    return { ...toOrderResponseDto(order), refundStatus };
  }

  // 비회원 주문 취소입니다(주문번호+연락처로 본인 확인). PATCH :id/cancel과 겹치지 않도록
  // POST를 씁니다.
  @Post('guest/cancel')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async cancelForGuest(@Body() dto: GuestCancelOrderDto): Promise<CancelOrderResponseDto> {
    const { order, refundStatus } = await this.cancellationService.cancelForGuest({
      orderNumber: dto.orderNumber,
      recipientPhone: dto.recipientPhone,
      reason: dto.reason,
      reasonCategory: dto.reasonCategory,
      refundAccount: dto.refundAccount,
    });
    return { ...toOrderResponseDto(order), refundStatus };
  }
}
