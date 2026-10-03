import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { StockMovement } from './domain/stock-movement.entity';
import { RestockSubscription } from './domain/restock-subscription.entity';
import { ProductPriceHistory } from './domain/product-price-history.entity';
import { WishlistItem } from '../wishlist/domain/wishlist-item.entity';
import { ProductService } from './product.service';
import { StockMovementService } from './stock-movement.service';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ProductPriceHistoryService } from './product-price-history.service';
import { ProductController } from './product.controller';
import { ProductAdminController } from './product-admin.controller';
import { StockMovementAdminController } from './stock-movement-admin.controller';
import { RestockSubscriptionAdminController } from './restock-subscription-admin.controller';
import { ProductPriceHistoryAdminController } from './product-price-history-admin.controller';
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
      ProductPriceHistory,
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
    ProductPriceHistoryAdminController,
  ],
  providers: [
    ProductService,
    StockMovementService,
    RestockSubscriptionService,
    ProductPriceHistoryService,
  ],
  exports: [
    ProductService,
    StockMovementService,
    RestockSubscriptionService,
    ProductPriceHistoryService,
  ],
})
export class ProductModule {}
