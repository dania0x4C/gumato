import { Body, Controller, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { GuestInitiatePaymentDto } from '../../dto/guest-initiate-payment.dto';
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
}
