import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { StockMovement } from './domain/stock-movement.entity';
import { ProductService } from './product.service';
import { StockMovementService } from './stock-movement.service';
import { ProductController } from './product.controller';
import { ProductAdminController } from './product-admin.controller';
import { StockMovementAdminController } from './stock-movement-admin.controller';
import { StorageModule } from '../../core/storage/storage.module';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Product, ProductOption, StockMovement]),
    StorageModule,
    AuditLogModule,
  ],
  controllers: [ProductController, ProductAdminController, StockMovementAdminController],
  providers: [ProductService, StockMovementService],
  exports: [ProductService, StockMovementService],
})
export class ProductModule {}
