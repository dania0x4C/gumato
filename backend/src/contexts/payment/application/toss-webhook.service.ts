import { timingSafeEqual } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';
import { TossWebhookBody } from '../infrastructure/toss/toss-payment.types';
import { PaymentReconcileService } from './payment-reconcile.service';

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
  ) {}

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
