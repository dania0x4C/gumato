import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { NicepayClient } from '../infrastructure/nicepay/nicepay.client';
import { NicepayTransaction } from '../infrastructure/nicepay/nicepay.types';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentAlertService } from './payment-alert.service';

// 결제사 웹훅 재전송 전에 응답하도록, 처리가 이보다 오래 걸리면 먼저 OK로 응답하고 처리는
// 이어갑니다. 그 사이 실패해도 5분 대사 크론과 일일 대사가 같은 결과로 맞추므로 유실되지 않습니다.
export const WEBHOOK_RESPONSE_BUDGET_MS = 8_000;

export type PgWebhookBody = Partial<NicepayTransaction>;

// 나이스페이 웹훅(결제 승인, 가상계좌 발급, 가상계좌 입금, 취소)을 처리합니다.
//
// 웹훅 본문은 누구나 이 URL로 보낼 수 있으므로 본문의 상태값을 그대로 믿지 않습니다.
// 본문에서는 "어느 결제인지"만 꺼내고, 실제 상태는 시크릿 키로 거래 조회 API를 불러 확인한
// 값으로만 반영합니다(주문 ID·금액도 대조). 그래서 위조 요청은 조회를 한 번 더 시킬 뿐입니다.
//
// 서명(hex(sha256(tid + amount + ediDate + secretKey)))이 틀려도 거절(401)하지 않습니다.
// 나이스페이가 웹훅 등록 때 보내는 샘플 데이터는 서명이 맞지 않는데, 이를 거절하면 등록 자체가
// 실패하고(U337), 서명 형식이 문서와 조금이라도 다르면 진짜 입금 알림까지 버리게 됩니다.
// 대신 서명이 맞는 경우에만 관리자 알림 같은 부수 효과를 냅니다.
//
// 처리 중 오류가 나면 예외를 그대로 던져 5xx로 응답합니다 — 결제사가 재전송하고, 상태 반영은
// 멱등이라 여러 번 와도 안전합니다. 모르는 결제(관리자 화면의 테스트 호출 등)는 OK로 넘깁니다.
@Injectable()
export class PgWebhookService {
  private readonly logger = new Logger(PgWebhookService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly pgClient: NicepayClient,
    private readonly reconcileService: PaymentReconcileService,
    private readonly alertService: PaymentAlertService,
  ) {}

  // 서명이 맞으면 true입니다. 틀리면 원인 파악용으로 형식만 남깁니다(값·서명은 남기지 않음).
  hasValidSignature(body: PgWebhookBody): boolean {
    if (!body.signature) {
      return false;
    }
    const valid = this.pgClient.verifyTransactionSignature(
      String(body.tid ?? ''),
      String(body.amount ?? ''),
      String(body.ediDate ?? ''),
      String(body.signature),
    );
    if (!valid) {
      this.logger.warn(
        `나이스페이 웹훅 서명 불일치(거래 조회로만 반영): 필드=${Object.keys(body).join(',')}, ediDate 형식=${String(
          body.ediDate ?? '',
        ).replace(/\d/g, '9')}, amount 타입=${typeof body.amount}`,
      );
    }
    return valid;
  }

  // 응답 시간 안에 끝나면 결과(오류 포함)를 그대로 돌려주고, 넘기면 먼저 응답합니다.
  async handleWithinBudget(
    body: PgWebhookBody,
    budgetMs = WEBHOOK_RESPONSE_BUDGET_MS,
  ): Promise<void> {
    const work = this.handle(body, this.hasValidSignature(body));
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

  async handle(body: PgWebhookBody, signatureValid = false): Promise<void> {
    const { orderId, tid } = body;
    if (!orderId || typeof orderId !== 'string' || !tid || typeof tid !== 'string') {
      return;
    }

    const payment = await this.paymentRepository.findOne({ where: { providerOrderId: orderId } });
    if (!payment) {
      this.logger.warn('알 수 없는 주문 ID의 나이스페이 웹훅을 무시했습니다.');
      // 서명이 맞는(진짜 나이스페이가 보낸) 결제완료인데 우리 주문이 없다면, 돈은 들어왔는데
      // 주문에 반영되지 않은 것입니다. 서명 없는 요청(관리자 화면 테스트 호출 등)은 알리지 않습니다.
      if (signatureValid && body.status === 'paid') {
        this.alertService.notifyAdmins(
          '주문을 찾을 수 없는 결제',
          `나이스페이에서 결제완료 알림이 왔지만 해당 주문을 찾지 못했습니다(금액 ${Number(
            body.amount ?? 0,
          ).toLocaleString()}원). 나이스페이 가맹점 관리자 화면에서 거래를 확인해주세요.`,
        );
      }
      return;
    }
    // 우리가 승인한 거래와 다른 거래 번호가 오면 그 거래를 조회합니다. 조회 결과의 주문 ID가
    // 이 결제와 다르면 상태 반영 단계에서 거절됩니다.
    const pg = await this.pgClient.getPayment(tid);
    await this.reconcileService.applyAndHandle(payment.id, pg);
  }
}
