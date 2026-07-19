import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Review } from './domain/review.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { ReviewService } from './review.service';
import { ReviewController } from './review.controller';
import { ReviewAdminController } from './review-admin.controller';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { StorageModule } from '../../core/storage/storage.module';

@Module({
  imports: [TypeOrmModule.forFeature([Review, OrderItem]), AuditLogModule, StorageModule],
  controllers: [ReviewController, ReviewAdminController],
  providers: [ReviewService],
  exports: [ReviewService],
})
export class ReviewModule {}
