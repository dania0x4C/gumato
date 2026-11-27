import { Body, Controller, HttpCode, Patch, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { GuestInitiatePaymentDto } from '../../dto/guest-initiate-payment.dto';
import { GuestRequestRefundDto } from '../../dto/guest-request-refund.dto';
import { GuestOrderIdentityDto } from '../../dto/guest-order-identity.dto';
import { GuestSubmitRefundAccountDto } from '../../dto/submit-refund-account.dto';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';
import { BankConfig } from '../../../../core/config/bank.config';

// 주문번호+연락처 조합 추측 시도를 어렵게 하기 위해 모두 제한합니다(비회원 주문조회와 동일).
@Controller('api/payments/guest')
export class GuestPaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async initiate(@Body() dto: GuestInitiatePaymentDto): Promise<PaymentResponseDto> {
    const { payment, checkout } = await this.paymentService.initiateForGuest(
      { orderNumber: dto.orderNumber, recipientPhone: dto.recipientPhone },
      dto.method,
      dto.depositorName,
    );
    return toPaymentResponseDto(payment, {
      bankAccount: this.configService.get<BankConfig>('bank'),
      checkout,
    });
  }

  // 비회원 주문조회 화면에서 결제 상태(가상계좌 입금 안내, 환불 진행)를 보여줍니다.
  @Post('lookup')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async lookup(@Body() dto: GuestOrderIdentityDto): Promise<PaymentResponseDto | null> {
    const payment = await this.paymentService.findForGuestOrder(dto);
    return payment
      ? toPaymentResponseDto(payment, { bankAccount: this.configService.get<BankConfig>('bank') })
      : null;
  }

  @Patch('request-refund')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async requestRefund(@Body() dto: GuestRequestRefundDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.requestRefundForGuest(
      { orderNumber: dto.orderNumber, recipientPhone: dto.recipientPhone },
      { reason: dto.reason, reasonCategory: dto.reasonCategory, refundAccount: dto.refundAccount },
    );
    return toPaymentResponseDto(payment);
  }

  @Patch('refund-account')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async submitRefundAccount(@Body() dto: GuestSubmitRefundAccountDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.submitRefundAccountForGuest(
      { orderNumber: dto.orderNumber, recipientPhone: dto.recipientPhone },
      dto.refundAccount,
    );
    return toPaymentResponseDto(payment);
  }
}
