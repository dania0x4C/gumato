import { Injectable, Logger } from '@nestjs/common';
import { NotificationService } from './notification.interface';
import { redactPii } from '../redact-pii.util';

// 카카오 알림톡(KakaoAlimtalkNotificationService)/SMS(SolapiNotificationService) 자격증명이
// 없을 때 최종적으로 대체되는 콘솔 로그 구현체입니다.
@Injectable()
export class ConsoleNotificationService implements NotificationService {
  private readonly logger = new Logger('Notification');

  async send(to: string, message: string): Promise<void> {
    // 운영에서 문자 설정이 빠지면 고객 연락처가 로그에 그대로 쌓이므로 가려서 남깁니다.
    this.logger.log(`[발송 예정] to=${redactPii(to)} message="${redactPii(message)}"`);
  }
}
