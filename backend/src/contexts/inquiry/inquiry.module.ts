import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Inquiry } from './domain/inquiry.entity';
import { InquiryService } from './inquiry.service';
import { InquiryController } from './inquiry.controller';
import { InquiryAdminController } from './inquiry-admin.controller';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { EmailModule } from '../../core/email/email.module';

@Module({
  imports: [TypeOrmModule.forFeature([Inquiry]), AuditLogModule, EmailModule],
  controllers: [InquiryController, InquiryAdminController],
  providers: [InquiryService],
})
export class InquiryModule {}
