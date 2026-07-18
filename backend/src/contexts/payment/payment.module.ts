import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './domain/payment.entity';
import { PAYMENT_STRATEGIES } from './domain/payment-strategy.interface';
import { BankTransferStrategy } from './infrastructure/strategies/bank-transfer.strategy';
import { CardStrategy } from './infrastructure/strategies/card.strategy';
import { TossStrategy } from './infrastructure/strategies/toss.strategy';
import { KakaoPayStrategy } from './infrastructure/strategies/kakao-pay.strategy';
import { PaymentService } from './application/payment.service';
import { PaymentController } from './presentation/public/payment.controller';
import { GuestPaymentController } from './presentation/public/guest-payment.controller';
import { CardPaymentController } from './presentation/public/card-payment.controller';
import { PaymentAdminController } from './presentation/admin/payment.controller';
import { OrderModule } from '../order/order.module';
import { NotificationModule } from '../../core/notification/notification.module';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [TypeOrmModule.forFeature([Payment]), OrderModule, NotificationModule, AuditLogModule],
  controllers: [
    PaymentController,
    GuestPaymentController,
    CardPaymentController,
    PaymentAdminController,
  ],
  providers: [
    BankTransferStrategy,
    CardStrategy,
    TossStrategy,
    KakaoPayStrategy,
    {
      provide: PAYMENT_STRATEGIES,
      useFactory: (
        bankTransferStrategy: BankTransferStrategy,
        cardStrategy: CardStrategy,
        tossStrategy: TossStrategy,
        kakaoPayStrategy: KakaoPayStrategy,
      ) => [bankTransferStrategy, cardStrategy, tossStrategy, kakaoPayStrategy],
      inject: [BankTransferStrategy, CardStrategy, TossStrategy, KakaoPayStrategy],
    },
    PaymentService,
  ],
})
export class PaymentModule {}
