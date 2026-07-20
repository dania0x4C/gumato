import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { PaymentService } from '../../application/payment.service';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';
import { RefundPaymentDto } from '../../dto/refund-payment.dto';
import { AdminPaymentQueryDto } from '../../dto/admin-payment-query.dto';
import { JwtAuthGuard } from '../../../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../core/guards/roles.guard';
import { Roles } from '../../../../core/decorators/roles.decorator';
import { CurrentUser } from '../../../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../../../core/guards/authenticated-user.interface';
import { UserRole } from '../../../user/domain/user-role.enum';

@Controller('api/admin/payments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class PaymentAdminController {
  constructor(private readonly paymentService: PaymentService) {}

  @Get()
  async findAll(@Query() query: AdminPaymentQueryDto): Promise<PaymentResponseDto[]> {
    const orderIds = query.orderIds
      ? query.orderIds
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : [];
    const payments = await this.paymentService.findAllForAdmin(orderIds);
    return payments.map((payment) => toPaymentResponseDto(payment));
  }

  @Patch(':id/confirm')
  async confirm(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.confirm(id, currentUser.email);
    return toPaymentResponseDto(payment);
  }

  @Patch(':id/refund')
  async refund(
    @Param('id') id: string,
    @Body() dto: RefundPaymentDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.refund(
      id,
      dto.reason,
      currentUser.email,
      dto.reasonCategory,
      dto.refundAccount,
    );
    return toPaymentResponseDto(payment);
  }
}
