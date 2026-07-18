import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'crypto';
import { NotificationService } from './notification.interface';
import { ConsoleNotificationService } from './console-notification.service';

const SOLAPI_MESSAGE_ENDPOINT = 'https://api.solapi.com/messages/v4/send';

// 솔라피 API는 요청마다 HMAC-SHA256 서명을 요구합니다.
// https://developers.solapi.com/references/authentication/api-key
const buildAuthorizationHeader = (apiKey: string, apiSecret: string): string => {
  const date = new Date().toISOString();
  const salt = randomBytes(16).toString('hex');
  const signature = createHmac('sha256', apiSecret)
    .update(date + salt)
    .digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
};

@Injectable()
export class SolapiNotificationService implements NotificationService {
  private readonly logger = new Logger('Notification');

  constructor(
    private readonly configService: ConfigService,
    private readonly fallback: ConsoleNotificationService,
  ) {}

  async send(to: string, message: string): Promise<void> {
    const apiKey = this.configService.get<string>('notification.solapiApiKey');
    const apiSecret = this.configService.get<string>('notification.solapiApiSecret');
    const senderPhone = this.configService.get<string>('notification.solapiSenderPhone');

    // 자격증명이 없으면(로컬 개발 등) 콘솔 로그로 대체합니다.
    if (!apiKey || !apiSecret || !senderPhone) {
      return this.fallback.send(to, message);
    }

    const response = await fetch(SOLAPI_MESSAGE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: buildAuthorizationHeader(apiKey, apiSecret),
      },
      body: JSON.stringify({
        message: {
          to: to.replace(/-/g, ''),
          from: senderPhone.replace(/-/g, ''),
          text: message,
        },
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`솔라피 발송 실패 (${response.status}): ${body}`);
      throw new Error('SMS 발송에 실패했습니다.');
    }
  }
}
