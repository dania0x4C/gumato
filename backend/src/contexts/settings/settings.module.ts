import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSettings } from './domain/app-settings.entity';
import { AppSettingsService } from './app-settings.service';
import { SettingsController } from './settings.controller';
import { SettingsAdminController } from './settings-admin.controller';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [TypeOrmModule.forFeature([AppSettings]), AuditLogModule],
  controllers: [SettingsController, SettingsAdminController],
  providers: [AppSettingsService],
  exports: [AppSettingsService],
})
export class SettingsModule {}
