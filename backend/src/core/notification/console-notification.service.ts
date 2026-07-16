import { Injectable, Logger } from '@nestjs/common';
import { NotificationService } from './notification.interface';

// TODO: 실제 문자/알림톡 API 연동 시 이 클래스 대신 새 구현체를 NOTIFICATION_SERVICE로 등록하세요.
@Injectable()
export class ConsoleNotificationService implements NotificationService {
  private readonly logger = new Logger('Notification');

  async send(to: string, message: string): Promise<void> {
    this.logger.log(`[발송 예정] to=${to} message="${message}"`);
  }
}
