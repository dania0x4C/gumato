import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { StockMovement } from './domain/stock-movement.entity';
import { RestockSubscription } from './domain/restock-subscription.entity';
import { ProductSalesStat } from './domain/product-sales-stat.entity';
import { WishlistItem } from '../wishlist/domain/wishlist-item.entity';
import { ProductService } from './product.service';
import { StockMovementService } from './stock-movement.service';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ProductSalesStatsService } from './product-sales-stats.service';
import { ProductController } from './product.controller';
import { ProductAdminController } from './product-admin.controller';
import { StockMovementAdminController } from './stock-movement-admin.controller';
import { RestockSubscriptionAdminController } from './restock-subscription-admin.controller';
import { StorageModule } from '../../core/storage/storage.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { EmailModule } from '../../core/email/email.module';
import { NotificationModule } from '../../core/notification/notification.module';
import { ReviewModule } from '../review/review.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Product,
      ProductOption,
      StockMovement,
      RestockSubscription,
      ProductSalesStat,
      WishlistItem,
    ]),
    StorageModule,
    AuditLogModule,
    EmailModule,
    NotificationModule,
    ReviewModule,
    SettingsModule,
  ],
  controllers: [
    ProductController,
    ProductAdminController,
    StockMovementAdminController,
    RestockSubscriptionAdminController,
  ],
  providers: [
    ProductService,
    StockMovementService,
    RestockSubscriptionService,
    ProductSalesStatsService,
  ],
  exports: [ProductService, StockMovementService, RestockSubscriptionService],
})
export class ProductModule {}
