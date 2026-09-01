import { Body, Controller, Patch, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { GuestInitiatePaymentDto } from '../../dto/guest-initiate-payment.dto';
import { GuestRequestRefundDto } from '../../dto/guest-request-refund.dto';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';
import { BankConfig } from '../../../../core/config/bank.config';

@Controller('api/payments/guest')
export class GuestPaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async initiate(@Body() dto: GuestInitiatePaymentDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.initiateForGuest(dto);
    return toPaymentResponseDto(payment, this.configService.get<BankConfig>('bank'));
  }

  // 주문번호+연락처 조합 추측 시도를 어렵게 하기 위해 제한합니다(비회원 주문조회와 동일한 이유).
  @Patch('request-refund')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async requestRefund(@Body() dto: GuestRequestRefundDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.requestRefundForGuest(dto);
    return toPaymentResponseDto(payment);
  }
}
