import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { PaymentService } from '../../application/payment.service';
import { PgWebhookBody, PgWebhookService } from '../../application/pg-webhook.service';
import { NicepayAuthResult } from '../../infrastructure/nicepay/nicepay.types';
import { PaymentResponseDto, toPaymentResponseDto } from '../../dto/payment-response.dto';

// 나이스페이 결제창 결과와 웹훅을 받는 엔드포인트입니다. 회원/비회원 주문 모두에서 쓰이므로
// JWT 인증을 요구하지 않는 대신, 서명·금액을 서버 값과 대조하고 시크릿 키로 승인·조회합니다.
@Controller('api/payments')
export class PgPaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly webhookService: PgWebhookService,
    private readonly configService: ConfigService,
  ) {}

  @Get('config')
  @SkipThrottle()
  config(): ReturnType<PaymentService['getPublicConfig']> {
    return this.paymentService.getPublicConfig();
  }

  // 결제창(AUTHNICE.requestPay)의 returnUrl입니다. 고객 브라우저가 나이스페이 화면에서 이 주소로
  // 폼(POST)을 보내오고, 승인을 마친 뒤 프론트 결과 페이지로 돌려보냅니다(303: GET으로 이동).
  @Post('nicepay/return')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async handleReturn(@Body() body: NicepayAuthResult, @Res() res: Response): Promise<void> {
    const result = await this.paymentService.approveFromReturn(body ?? {});
    const frontendUrl = this.configService.get<string>('app.frontendUrl') ?? '';
    const params = new URLSearchParams();
    if (result.orderId) {
      params.set('orderId', result.orderId);
    }
    if (!result.ok) {
      params.set('error', result.message ?? '결제에 실패했습니다.');
    }
    res.redirect(303, `${frontendUrl}/payments/result?${params.toString()}`);
  }

  // 결제 결과 페이지가 승인 결과(가상계좌 정보 등)를 보여줄 때 씁니다.
  @Get('nicepay/result/:orderId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async result(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ): Promise<PaymentResponseDto> {
    return toPaymentResponseDto(await this.paymentService.findResultByProviderOrderId(orderId));
  }

  // 나이스페이 가맹점 관리자 > 웹훅에 이 URL(https://도메인/api/payments/nicepay/webhook)을
  // 결제수단(카드, 가상계좌)별로 등록합니다. 나이스페이는 응답 본문이 "OK"(text/html)가 아니면
  // 실패로 보고 재전송하므로 처리량 제한을 걸지 않습니다.
  @Post('nicepay/webhook')
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @SkipThrottle()
  async webhook(@Body() body: PgWebhookBody): Promise<string> {
    const payload = body ?? {};
    this.webhookService.verifySignature(payload);
    await this.webhookService.handleWithinBudget(payload);
    return 'OK';
  }
}
