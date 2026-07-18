import { Module } from '@nestjs/common';
import { EMAIL_SERVICE } from './email.interface';
import { ConsoleEmailService } from './console-email.service';
import { ResendEmailService } from './resend-email.service';

@Module({
  providers: [ConsoleEmailService, { provide: EMAIL_SERVICE, useClass: ResendEmailService }],
  exports: [EMAIL_SERVICE],
})
export class EmailModule {}
