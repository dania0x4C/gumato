import { Body, Controller, Param, Patch, UseGuards } from '@nestjs/common';
import { OrderCancellationService } from '../../application/order-cancellation.service';
import { AdminCancelOrderWithRefundDto } from '../../dto/cancel-order-with-refund.dto';
import { toOrderResponseDto } from '../../../order/dto/order-response.dto';
import { CancelOrderResponseDto } from '../public/order-cancellation.controller';
import { JwtAuthGuard } from '../../../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../core/guards/roles.guard';
import { Roles } from '../../../../core/decorators/roles.decorator';
import { CurrentUser } from '../../../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../../../core/guards/authenticated-user.interface';
import { UserRole } from '../../../user/domain/user-role.enum';

@Controller('api/admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class OrderCancellationAdminController {
  constructor(private readonly cancellationService: OrderCancellationService) {}

  // 발송 전 주문 취소입니다. 결제가 끝난 주문이면 환불까지 함께 처리합니다.
  @Patch(':id/cancel')
  async cancel(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminCancelOrderWithRefundDto,
  ): Promise<CancelOrderResponseDto> {
    const { order, refundStatus } = await this.cancellationService.cancelForAdmin(
      id,
      {
        reason: dto.reason,
        reasonCategory: dto.reasonCategory,
        refundReceiveAccount: dto.refundReceiveAccount,
        refundAccount: dto.refundAccount,
      },
      currentUser.email,
    );
    return { ...toOrderResponseDto(order), refundStatus };
  }
}
