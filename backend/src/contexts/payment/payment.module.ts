import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './domain/payment.entity';
import { PAYMENT_STRATEGIES } from './domain/payment-strategy.interface';
import { BankTransferStrategy } from './infrastructure/strategies/bank-transfer.strategy';
import { PaymentService } from './application/payment.service';
import { PaymentController } from './presentation/public/payment.controller';
import { PaymentAdminController } from './presentation/admin/payment.controller';
import { OrderModule } from '../order/order.module';

@Module({
  imports: [TypeOrmModule.forFeature([Payment]), OrderModule],
  controllers: [PaymentController, PaymentAdminController],
  providers: [
    BankTransferStrategy,
    {
      provide: PAYMENT_STRATEGIES,
      useFactory: (bankTransferStrategy: BankTransferStrategy) => [bankTransferStrategy],
      inject: [BankTransferStrategy],
    },
    PaymentService,
  ],
})
export class PaymentModule {}
