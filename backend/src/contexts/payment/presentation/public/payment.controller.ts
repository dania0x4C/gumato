import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { InitiatePaymentDto } from '../../dto/initiate-payment.dto';
import { RequestRefundDto } from '../../dto/request-refund.dto';
import { SubmitRefundAccountDto } from '../../dto/submit-refund-account.dto';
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

  // 결제를 시작합니다. 같은 주문으로 다시 호출하면 재시도/결제수단 변경으로 처리됩니다.
  // 응답의 checkout 값으로 프론트가 토스 결제창을 엽니다.
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async initiate(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: InitiatePaymentDto,
  ): Promise<PaymentResponseDto> {
    const { payment, checkout } = await this.paymentService.initiate(
      currentUser.userId,
      dto.orderId,
      dto.method,
      dto.depositorName,
    );
    return toPaymentResponseDto(payment, {
      bankAccount: this.configService.get<BankConfig>('bank'),
      checkout,
    });
  }

  // 내 주문들의 결제 정보(가상계좌 입금 안내, 환불 진행 상태 등)입니다.
  @Get('mine')
  async findMine(@CurrentUser() currentUser: AuthenticatedUser): Promise<PaymentResponseDto[]> {
    const payments = await this.paymentService.findForUserOrders(currentUser.userId);
    const bankAccount = this.configService.get<BankConfig>('bank');
    return payments.map((payment) => toPaymentResponseDto(payment, { bankAccount }));
  }

  // 발송 후 하자/오배송 건에 한해 고객이 직접 환불을 요청합니다. 자동으로 환불되지
  // 않고 '요청됨' 상태로만 남으며, 관리자가 확인 후 승인/반려합니다.
  @Patch(':orderId/request-refund')
  async requestRefund(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Body() dto: RequestRefundDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.requestRefundForUser(currentUser.userId, orderId, {
      reason: dto.reason,
      reasonCategory: dto.reasonCategory,
      refundAccount: dto.refundAccount,
    });
    return toPaymentResponseDto(payment);
  }

  // 취소된 주문에 가상계좌 입금이 들어온 경우, 고객이 환불받을 계좌를 입력하면 바로 환불합니다.
  @Patch(':orderId/refund-account')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async submitRefundAccount(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Body() dto: SubmitRefundAccountDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.submitRefundAccountForUser(
      currentUser.userId,
      orderId,
      dto.refundAccount,
    );
    return toPaymentResponseDto(payment);
  }
}
