import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuditLog } from './domain/audit-log.entity';
import { AuditLogService } from './audit-log.service';
import { AuditLogAdminController } from './audit-log-admin.controller';

@Module({
  imports: [TypeOrmModule.forFeature([AdminAuditLog])],
  controllers: [AuditLogAdminController],
  providers: [AuditLogService],
  exports: [AuditLogService],
})
export class AuditLogModule {}
