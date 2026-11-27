import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as Sentry from '@sentry/nestjs';
import { OrderService } from '../../order/order.service';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';
import { JobLockService } from '../infrastructure/job-lock.service';
import { OrderCancellationService } from './order-cancellation.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentRefundService } from './payment-refund.service';
import { PaymentAlertService } from './payment-alert.service';
import { JobHeartbeatService } from './job-heartbeat.service';

const FREQUENT_LOCK_TTL_MS = 4 * 60 * 1000;
const DAILY_LOCK_TTL_MS = 60 * 60 * 1000;
const STALE_ALERT_INTERVAL_MS = 60 * 60 * 1000;

// 결제 관련 주기 작업입니다. 웹훅이 유실되거나 토스 응답을 못 받은 경우에도 결국 올바른
// 상태로 수렴하게 만드는 안전망입니다.
//
// 5분마다: 1) 결과를 모르는 환불 마무리 → 2) 무효화 못 한 가상계좌 재시도 → 3) 결제대기 건
//   토스 대사 → 4) 환불됐는데 주문이 남은 건 정리 → 5) 기한 지난 주문 자동 취소(재고 해제).
//   대사를 취소보다 먼저 해야, 실제로는 입금된 주문을 취소하지 않습니다.
// 매일 새벽 4시: 최근 30일 결제완료·환불 건을 토스와 대조(외부 취소, 가상계좌 환불 입금 실패).
//
// 예전에는 입금확인이 수동이라 "입금됐는데 관리자가 못 본 주문"이 자동취소될까 봐 이
// 크론을 꺼뒀고, 그 결과 미입금 주문이 재고를 무기한 붙잡았습니다. 이제 가상계좌·카드는
// 토스가 결제 여부를 알려주므로 다시 켭니다(수동 무통장입금 주문은 대상에서 제외).
@Injectable()
export class PaymentMaintenanceTask {
  private readonly logger = new Logger(PaymentMaintenanceTask.name);
  private running = false;
  private lastStaleAlertAt = 0;

  constructor(
    private readonly orderService: OrderService,
    private readonly cancellationService: OrderCancellationService,
    private readonly reconcileService: PaymentReconcileService,
    private readonly refundService: PaymentRefundService,
    private readonly tossClient: TossPaymentsClient,
    private readonly jobLock: JobLockService,
    private readonly heartbeat: JobHeartbeatService,
    private readonly alertService: PaymentAlertService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    // 같은 서버에서 이전 실행이 아직 끝나지 않았으면 겹쳐 돌지 않습니다.
    if (this.running) {
      return;
    }
    const release = await this.jobLock.acquire('payment-maintenance', FREQUENT_LOCK_TTL_MS);
    if (!release) {
      // 다른 서버가 실행 중입니다. 이 서버의 하트비트는 그대로 둡니다(그 서버가 갱신).
      this.heartbeat.markSuccess();
      return;
    }
    this.running = true;
    try {
      if (this.tossClient.isConfigured()) {
        await this.refundService.resolvePendingCancellations();
        await this.refundService.retryPendingVoids();
        await this.reconcileService.reconcilePendingPayments();
      }
      await this.cancellationService.repairRefundedOrders();
      await this.expireOverdueOrders();
      this.heartbeat.markSuccess();
    } catch (error) {
      this.heartbeat.markFailure(error);
      Sentry.captureException(error);
      this.logger.error(`결제 정기 작업 실패: ${String(error)}`);
    } finally {
      this.running = false;
      await release();
    }
  }

  @Cron('0 0 4 * * *', { timeZone: 'Asia/Seoul' })
  async runDaily(): Promise<void> {
    if (!this.tossClient.isConfigured()) {
      return;
    }
    const release = await this.jobLock.acquire('payment-daily-reconcile', DAILY_LOCK_TTL_MS);
    if (!release) {
      return;
    }
    try {
      const result = await this.reconcileService.reconcileRecentCapturedPayments();
      this.logger.log(
        `일일 결제 대사: ${result.checked}건 확인, ${result.changed}건 반영, ${result.failed}건 실패`,
      );
    } catch (error) {
      Sentry.captureException(error);
      this.alertService.notifyAdmins('일일 결제 대사 실패', String(error));
    } finally {
      await release();
    }
  }

  // 정기 작업이 15분 넘게 성공하지 못하면 관리자에게 알립니다(한 시간에 한 번까지만).
  @Cron(CronExpression.EVERY_10_MINUTES)
  watchdog(): void {
    const snapshot = this.heartbeat.snapshot();
    if (!snapshot.stale || Date.now() - this.lastStaleAlertAt < STALE_ALERT_INTERVAL_MS) {
      return;
    }
    this.lastStaleAlertAt = Date.now();
    this.alertService.notifyAdmins(
      '결제 정기 작업 멈춤',
      `미입금 주문 정리·환불 확인·대사 작업이 15분 넘게 성공하지 못했습니다. 마지막 성공: ${
        snapshot.lastSuccessAt?.toISOString() ?? '없음'
      }, 마지막 오류: ${snapshot.lastError ?? '없음'}. 서버 로그를 확인해주세요.`,
    );
  }

  async expireOverdueOrders(): Promise<number> {
    const overdue = await this.orderService.findOverdueOrders();
    let canceled = 0;
    for (const order of overdue) {
      try {
        const result = await this.cancellationService.cancelOverdue(order);
        if (result) {
          canceled += 1;
        }
      } catch (error) {
        Sentry.captureException(error);
        this.logger.warn(`기한 초과 주문 취소 실패 (${order.orderNumber}): ${String(error)}`);
      }
    }
    if (canceled > 0) {
      this.logger.log(`결제 기한 초과로 ${canceled}건의 주문을 자동 취소했습니다.`);
    }
    return canceled;
  }
}
