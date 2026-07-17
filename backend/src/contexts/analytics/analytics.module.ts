import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../payment/domain/payment.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { Product } from '../product/domain/product.entity';
import { AnalyticsService } from './analytics.service';
import { AnalyticsAdminController } from './analytics-admin.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Payment, OrderItem, Product])],
  controllers: [AnalyticsAdminController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
