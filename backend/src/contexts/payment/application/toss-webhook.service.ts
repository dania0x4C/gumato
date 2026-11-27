import { timingSafeEqual } from 'crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';
import { TossWebhookBody } from '../infrastructure/toss/toss-payment.types';
import { verifyTossWebhookSignature } from '../infrastructure/toss/toss-webhook-signature';
import { PaymentReconcileService } from './payment-reconcile.service';

// 토스는 10초 안에 200을 받지 못하면 실패로 보고 재전송합니다. 처리(토스 조회 + DB 반영)가
// 이보다 오래 걸리면 먼저 200으로 응답하고 처리는 계속 이어갑니다. 그 사이 실패해도 5분 대사
// 크론과 일일 대사가 같은 결과로 맞추므로 유실되지 않습니다.
export const WEBHOOK_RESPONSE_BUDGET_MS = 8_000;

const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

// 토스 웹훅(PAYMENT_STATUS_CHANGED, DEPOSIT_CALLBACK)을 처리합니다.
//
// 웹훅 본문은 누구나 이 URL로 보낼 수 있으므로 본문의 상태값을 그대로 믿지 않습니다.
// 본문에서는 "어느 결제인지"만 꺼내고, 실제 상태는 시크릿 키로 토스 결제 조회 API를 불러
// 확인한 값으로만 반영합니다. 그래서 위조된 웹훅은 기껏해야 "조회를 한 번 더" 시킬 뿐입니다.
// 가상계좌는 승인 때 받아둔 secret과도 대조해 엉뚱한 요청은 조회 전에 걸러냅니다.
//
// 처리 중 오류가 나면 예외를 그대로 던져 5xx로 응답합니다 — 토스가 재전송(최대 7회)하고,
// 상태 반영은 멱등이라 여러 번 와도 안전합니다. 모르는 결제/이벤트는 200으로 넘깁니다.
@Injectable()
export class TossWebhookService {
  private readonly logger = new Logger(TossWebhookService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly tossClient: TossPaymentsClient,
    private readonly reconcileService: PaymentReconcileService,
    private readonly configService: ConfigService,
  ) {}

  // 웹훅 보안 키를 설정한 경우에만 서명을 검증합니다. 서명 검증이 없어도 상태는 토스 조회로만
  // 반영하므로 안전하지만, 위조 요청이 우리 서버에서 토스 조회를 일으키는 것까지 막습니다.
  verifySignature(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ): void {
    const securityKey = this.configService.get<string>('payment.webhookSecurityKey');
    if (!securityKey) {
      return;
    }
    const header = (name: string): string | undefined => {
      const value = headers[name];
      return Array.isArray(value) ? value[0] : value;
    };
    const result = verifyTossWebhookSignature({
      rawBody: rawBody?.toString('utf8') ?? '',
      signatureHeader: header('tosspayments-webhook-signature'),
      transmissionTimeHeader: header('tosspayments-webhook-transmission-time'),
      securityKey,
    });
    if (!result.ok) {
      this.logger.warn(`토스 웹훅 서명 검증 실패: ${result.reason}`);
      throw new UnauthorizedException('웹훅 서명이 올바르지 않습니다.');
    }
  }

  // 응답 시간 안에 끝나면 결과(오류 포함)를 그대로 돌려주고, 넘기면 200으로 먼저 응답합니다.
  async handleWithinBudget(
    body: TossWebhookBody,
    budgetMs = WEBHOOK_RESPONSE_BUDGET_MS,
  ): Promise<void> {
    const work = this.handle(body);
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), budgetMs);
    });
    try {
      const result = await Promise.race([work.then(() => 'done' as const), timeout]);
      if (result === 'timeout') {
        this.logger.warn('웹훅 처리가 길어져 먼저 응답하고 이어서 처리합니다.');
        work.catch((error) => {
          Sentry.captureException(error);
          this.logger.error(`웹훅 후속 처리 실패(대사 크론이 다시 맞춥니다): ${String(error)}`);
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async handle(body: TossWebhookBody): Promise<void> {
    const orderId = body.data?.orderId ?? body.orderId;
    if (!orderId || typeof orderId !== 'string') {
      return;
    }

    const payment = await this.paymentRepository
      .createQueryBuilder('payment')
      .leftJoinAndSelect('payment.order', 'order')
      .addSelect('payment.providerSecret')
      .where('payment.providerOrderId = :orderId', { orderId })
      .getOne();
    if (!payment) {
      this.logger.warn('알 수 없는 주문 ID의 토스 웹훅을 무시했습니다.');
      return;
    }

    const providedSecret = body.data?.secret ?? body.secret;
    if (
      payment.providerSecret &&
      typeof providedSecret === 'string' &&
      !safeEqual(payment.providerSecret, providedSecret)
    ) {
      this.logger.warn(`secret이 일치하지 않는 토스 웹훅을 무시했습니다 (payment ${payment.id}).`);
      return;
    }

    const paymentKey =
      typeof body.data?.paymentKey === 'string' ? body.data.paymentKey : payment.providerPaymentKey;
    const toss = paymentKey
      ? await this.tossClient.getPayment(paymentKey)
      : await this.tossClient.getPaymentByOrderId(orderId);
    await this.reconcileService.applyAndHandle(payment.id, toss);
  }
}
