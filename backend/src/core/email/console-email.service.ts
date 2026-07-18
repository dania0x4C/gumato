import { Injectable, Logger } from '@nestjs/common';
import { EmailService } from './email.interface';

// TODO: 실제 이메일 발송 API 연동 시 이 클래스 대신 새 구현체를 EMAIL_SERVICE로 등록하세요.
@Injectable()
export class ConsoleEmailService implements EmailService {
  private readonly logger = new Logger('Email');

  async send(to: string, subject: string, body: string): Promise<void> {
    this.logger.log(`[발송 예정] to=${to} subject="${subject}" body="${body}"`);
  }
}
