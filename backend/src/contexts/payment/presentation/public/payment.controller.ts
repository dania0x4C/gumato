import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { InitiatePaymentDto } from '../../dto/initiate-payment.dto';
import { RequestRefundDto } from '../../dto/request-refund.dto';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';
import { JwtAuthGuard } from '../../../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../../../core/guards/authenticated-user.interface';
import { BankConfig } from '../../../../core/config/bank.config';

@Controller('api/payments')
@UseGuards(JwtAuthGuard)
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async initiate(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: InitiatePaymentDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.initiate(currentUser.userId, dto);
    return toPaymentResponseDto(payment, this.configService.get<BankConfig>('bank'));
  }

  // 발송 후 하자/오배송 건에 한해 고객이 직접 환불을 요청합니다. 자동으로 환불되지
  // 않고 '요청됨' 상태로만 남으며, 관리자가 확인 후 승인/반려합니다.
  @Patch(':orderId/request-refund')
  async requestRefund(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Body() dto: RequestRefundDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.requestRefundForUser(
      currentUser.userId,
      orderId,
      dto.reason,
      dto.reasonCategory,
    );
    return toPaymentResponseDto(payment);
  }
}
