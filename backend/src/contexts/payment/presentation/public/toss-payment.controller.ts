import { Body, Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import { Request } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { TossWebhookService } from '../../application/toss-webhook.service';
import { LegacyCardConfirmDto, TossConfirmDto } from '../../dto/toss-confirm.dto';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';
import { TossWebhookBody } from '../../infrastructure/toss/toss-payment.types';

// 토스 결제창이 브라우저를 성공 URL로 리다이렉트시키면, 프론트가 그 값을 그대로 승인
// 엔드포인트로 전달합니다. 회원/비회원 주문 모두에서 호출되므로 JWT 인증을 요구하지 않는
// 대신, 서버가 금액을 대조하고 토스 승인 API(시크릿 키)로 결제를 확정합니다.
@Controller('api/payments')
export class TossPaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly webhookService: TossWebhookService,
  ) {}

  @Post('toss/confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirm(@Body() dto: TossConfirmDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.confirmTossPayment(
      dto.orderId,
      dto.paymentKey,
      dto.amount,
    );
    return toPaymentResponseDto(payment);
  }

  // 배포 전에 결제창을 연 고객용 예전 경로입니다(그때는 payment.id가 토스 orderId였고,
  // 마이그레이션이 그 값을 providerOrderId로 옮겨둡니다).
  @Post('card/confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirmLegacyCard(@Body() dto: LegacyCardConfirmDto): Promise<PaymentResponseDto> {
    const payment = await this.paymentService.confirmTossPayment(
      dto.paymentId,
      dto.paymentKey,
      dto.amount,
    );
    return toPaymentResponseDto(payment);
  }

  // 토스 개발자센터 > 웹훅에 이 URL(https://도메인/api/payments/toss/webhook)을 등록하고
  // PAYMENT_STATUS_CHANGED, DEPOSIT_CALLBACK 이벤트를 선택합니다. 토스는 10초 안에 200을
  // 받지 못하면 재전송하므로 처리량 제한을 걸지 않습니다. 본문 형식이 이벤트마다 달라
  // DTO 검증 대신 서비스에서 필요한 값만 꺼내 쓰고, 상태는 토스 조회 API로 확인합니다.
  @Post('toss/webhook')
  @HttpCode(200)
  @SkipThrottle()
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: TossWebhookBody,
  ): Promise<{ ok: true }> {
    this.webhookService.verifySignature(req.rawBody, req.headers);
    await this.webhookService.handleWithinBudget(body ?? {});
    return { ok: true };
  }
}
