import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentService } from '../../application/payment.service';
import { InitiatePaymentDto } from '../../dto/initiate-payment.dto';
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
  async initiate(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: InitiatePaymentDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.initiate(currentUser.userId, dto);
    return toPaymentResponseDto(payment, this.configService.get<BankConfig>('bank'));
  }
}
