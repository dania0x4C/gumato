import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from './domain/order.entity';
import { OrderItem } from './domain/order-item.entity';
import { Product } from '../product/domain/product.entity';
import { OrderService } from './order.service';
import { OrderController } from './order.controller';
import { OrderAdminController } from './order-admin.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, Product])],
  controllers: [OrderController, OrderAdminController],
  providers: [OrderService],
  exports: [OrderService],
})
export class OrderModule {}
