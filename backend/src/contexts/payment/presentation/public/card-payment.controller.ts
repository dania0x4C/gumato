import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { CardConfirmDto } from '../../dto/card-confirm.dto';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';

// 토스페이먼츠 결제위젯이 브라우저를 성공 URL로 리다이렉트시키면, 프론트가 그 값을 그대로
// 이 엔드포인트로 전달합니다. 회원/비회원 주문 모두에서 호출되므로 JWT 인증을 요구하지
// 않는 대신, PaymentService/CardStrategy가 paymentKey를 토스 서버에 재검증합니다.
@Controller('api/payments/card')
export class CardPaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('confirm')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirm(@Body() dto: CardConfirmDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.confirmCardPayment(
      dto.paymentId,
      dto.paymentKey,
      dto.amount,
    );
    return toPaymentResponseDto(payment);
  }
}
