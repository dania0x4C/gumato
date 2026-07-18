import { Module } from '@nestjs/common';
import { NOTIFICATION_SERVICE } from './notification.interface';
import { ConsoleNotificationService } from './console-notification.service';
import { SolapiNotificationService } from './solapi-notification.service';

@Module({
  providers: [
    ConsoleNotificationService,
    { provide: NOTIFICATION_SERVICE, useClass: SolapiNotificationService },
  ],
  exports: [NOTIFICATION_SERVICE],
})
export class NotificationModule {}
