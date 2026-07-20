import { Module } from '@nestjs/common';
import { EMAIL_SERVICE } from './email.interface';
import { ConsoleEmailService } from './console-email.service';
import { GmailEmailService } from './gmail-email.service';

@Module({
  providers: [ConsoleEmailService, { provide: EMAIL_SERVICE, useClass: GmailEmailService }],
  exports: [EMAIL_SERVICE],
})
export class EmailModule {}
