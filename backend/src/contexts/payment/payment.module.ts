import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './domain/payment.entity';
import { PaymentCancellation } from './domain/payment-cancellation.entity';
import { TossPaymentsClient } from './infrastructure/toss/toss-payments.client';
import { PaymentService } from './application/payment.service';
import { PaymentStateService } from './application/payment-state.service';
import { PaymentRefundService } from './application/payment-refund.service';
import { PaymentReconcileService } from './application/payment-reconcile.service';
import { PaymentAlertService } from './application/payment-alert.service';
import { OrderCancellationService } from './application/order-cancellation.service';
import { TossWebhookService } from './application/toss-webhook.service';
import { PaymentMaintenanceTask } from './application/payment-maintenance.task';
import { JobHeartbeatService } from './application/job-heartbeat.service';
import { JobLockService } from './infrastructure/job-lock.service';
import { PaymentHealthController } from './presentation/public/payment-health.controller';
import { PaymentController } from './presentation/public/payment.controller';
import { GuestPaymentController } from './presentation/public/guest-payment.controller';
import { TossPaymentController } from './presentation/public/toss-payment.controller';
import { OrderCancellationController } from './presentation/public/order-cancellation.controller';
import { PaymentAdminController } from './presentation/admin/payment.controller';
import { OrderCancellationAdminController } from './presentation/admin/order-cancellation-admin.controller';
import { OrderModule } from '../order/order.module';
import { NotificationModule } from '../../core/notification/notification.module';
import { EmailModule } from '../../core/email/email.module';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, PaymentCancellation]),
    OrderModule,
    NotificationModule,
    EmailModule,
    AuditLogModule,
  ],
  controllers: [
    // 비회원 경로(api/payments/guest, api/payments/toss)를 회원용 api/payments 컨트롤러보다
    // 먼저 등록합니다.
    GuestPaymentController,
    TossPaymentController,
    PaymentController,
    OrderCancellationController,
    PaymentAdminController,
    OrderCancellationAdminController,
    PaymentHealthController,
  ],
  providers: [
    TossPaymentsClient,
    PaymentAlertService,
    PaymentStateService,
    PaymentRefundService,
    PaymentReconcileService,
    OrderCancellationService,
    PaymentService,
    TossWebhookService,
    PaymentMaintenanceTask,
    JobHeartbeatService,
    JobLockService,
  ],
})
export class PaymentModule {}
