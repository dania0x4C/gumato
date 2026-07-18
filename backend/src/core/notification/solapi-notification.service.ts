import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationService } from './notification.interface';
import { ConsoleNotificationService } from './console-notification.service';
import { SOLAPI_MESSAGE_ENDPOINT, buildSolapiAuthorizationHeader } from './solapi-auth.util';
import { redactPii } from '../redact-pii.util';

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
        Authorization: buildSolapiAuthorizationHeader(apiKey, apiSecret),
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
      // 에러 응답에 요청 내용(수신번호 등)이 그대로 에코될 수 있어 로그에 남기기 전에 가립니다.
      this.logger.error(`솔라피 발송 실패 (${response.status}): ${redactPii(body)}`);
      throw new Error('SMS 발송에 실패했습니다.');
    }
  }
}
