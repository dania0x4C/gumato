import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from './domain/order.entity';
import { OrderItem } from './domain/order-item.entity';
import { OrderStatusHistory } from './domain/order-status-history.entity';
import { Product } from '../product/domain/product.entity';
import { ProductOption } from '../product/domain/product-option.entity';
import { Payment } from '../payment/domain/payment.entity';
import { OrderService } from './order.service';
import { OrderController } from './order.controller';
import { OrderAdminController } from './order-admin.controller';
import { GuestOrderController } from './guest-order.controller';
import { OrderExpirationTask } from './order-expiration.task';
import { NotificationModule } from '../../core/notification/notification.module';
import { EmailModule } from '../../core/email/email.module';
import { ProductModule } from '../product/product.module';
import { CouponModule } from '../coupon/coupon.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      OrderStatusHistory,
      Product,
      ProductOption,
      Payment,
    ]),
    NotificationModule,
    EmailModule,
    ProductModule,
    CouponModule,
    AuditLogModule,
    SettingsModule,
  ],
  controllers: [OrderController, OrderAdminController, GuestOrderController],
  providers: [OrderService, OrderExpirationTask],
  exports: [OrderService],
})
export class OrderModule {}
