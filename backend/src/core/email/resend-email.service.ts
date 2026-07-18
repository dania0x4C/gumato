import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailService } from './email.interface';
import { ConsoleEmailService } from './console-email.service';
import { redactPii } from '../redact-pii.util';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

@Injectable()
export class ResendEmailService implements EmailService {
  private readonly logger = new Logger('Email');

  constructor(
    private readonly configService: ConfigService,
    private readonly fallback: ConsoleEmailService,
  ) {}

  async send(to: string, subject: string, body: string): Promise<void> {
    const apiKey = this.configService.get<string>('email.resendApiKey');
    const fromAddress = this.configService.get<string>('email.fromAddress');

    // 자격증명이 없으면(로컬 개발 등) 콘솔 로그로 대체합니다.
    if (!apiKey || !fromAddress) {
      return this.fallback.send(to, subject, body);
    }

    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        subject,
        text: body,
      }),
    });

    if (!response.ok) {
      const responseBody = await response.text();
      // 에러 응답에 요청 내용(수신 이메일 등)이 그대로 에코될 수 있어 로그에 남기기 전에 가립니다.
      this.logger.error(`Resend 발송 실패 (${response.status}): ${redactPii(responseBody)}`);
      throw new Error('이메일 발송에 실패했습니다.');
    }
  }
}
