import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as Sentry from '@sentry/nestjs';
import { OrderService } from '../../order/order.service';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';
import { OrderCancellationService } from './order-cancellation.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentRefundService } from './payment-refund.service';

// 결제 관련 주기 작업입니다. 웹훅이 유실되거나 토스 응답을 못 받은 경우에도 결국 올바른
// 상태로 수렴하게 만드는 안전망입니다.
//
// 1) 결과를 모르는 환불 마무리 → 2) 결제대기 건을 토스 기준으로 대사 → 3) 기한 지난 주문
//    자동 취소(재고 해제). 대사를 먼저 해야, 실제로는 입금된 주문을 취소하지 않습니다.
//
// 예전에는 입금확인이 수동이라 "입금됐는데 관리자가 못 본 주문"이 자동취소될까 봐 이
// 크론을 꺼뒀고, 그 결과 미입금 주문이 재고를 무기한 붙잡았습니다. 이제 가상계좌·카드는
// 토스가 결제 여부를 알려주므로 다시 켭니다(수동 무통장입금 주문은 대상에서 제외).
@Injectable()
export class PaymentMaintenanceTask {
  private readonly logger = new Logger(PaymentMaintenanceTask.name);
  private running = false;

  constructor(
    private readonly orderService: OrderService,
    private readonly cancellationService: OrderCancellationService,
    private readonly reconcileService: PaymentReconcileService,
    private readonly refundService: PaymentRefundService,
    private readonly tossClient: TossPaymentsClient,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    // 이전 실행이 아직 끝나지 않았으면 겹쳐 돌지 않습니다(같은 주문을 동시에 처리하지 않도록).
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      if (this.tossClient.isConfigured()) {
        await this.refundService.resolvePendingCancellations();
        await this.refundService.retryPendingVoids();
        await this.reconcileService.reconcilePendingPayments();
      }
      await this.expireOverdueOrders();
    } catch (error) {
      Sentry.captureException(error);
      this.logger.error(`결제 정기 작업 실패: ${String(error)}`);
    } finally {
      this.running = false;
    }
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
