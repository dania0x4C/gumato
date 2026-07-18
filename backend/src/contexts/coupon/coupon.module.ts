import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Coupon } from './domain/coupon.entity';
import { CouponService } from './coupon.service';
import { CouponController } from './coupon.controller';
import { CouponAdminController } from './coupon-admin.controller';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [TypeOrmModule.forFeature([Coupon]), AuditLogModule],
  controllers: [CouponController, CouponAdminController],
  providers: [CouponService],
  exports: [CouponService],
})
export class CouponModule {}
