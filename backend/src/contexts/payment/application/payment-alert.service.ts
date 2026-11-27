import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { EMAIL_SERVICE, EmailService } from '../../../core/email/email.interface';

// 돈과 주문 상태가 어긋날 수 있는 상황(자동 복구가 안 되는 경우)을 관리자에게 바로
// 알립니다. 로그만 남기면 아무도 모르는 사이에 고객 돈이 묶여 있게 됩니다.
@Injectable()
export class PaymentAlertService {
  private readonly logger = new Logger(PaymentAlertService.name);

  constructor(
    private readonly configService: ConfigService,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
  ) {}

  notifyAdmins(title: string, detail: string): void {
    this.logger.error(`${title} — ${detail}`);
    Sentry.captureMessage(`[결제] ${title}: ${detail}`, 'error');
    const adminEmails = this.configService.get<string[]>('admin.adminEmails') ?? [];
    for (const adminEmail of adminEmails) {
      void this.emailService
        .send(adminEmail, `[Gumato] 결제 확인 필요: ${title}`, detail)
        .catch((error) => Sentry.captureException(error));
    }
  }
}
