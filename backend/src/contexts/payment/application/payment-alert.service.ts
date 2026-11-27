import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { EMAIL_SERVICE, EmailService } from '../../../core/email/email.interface';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../../core/notification/notification.interface';

// 돈과 주문 상태가 어긋날 수 있는 상황(자동 복구가 안 되는 경우)을 관리자에게 바로
// 알립니다. 로그만 남기면 아무도 모르는 사이에 고객 돈이 묶여 있게 됩니다.
//
// 메일 설정이 틀리면(앱 비밀번호 만료 등) 모든 알림이 조용히 사라지므로, 메일과 별개로
// 관리자 휴대폰 문자(ADMIN_ALERT_PHONES)로도 보내고 Sentry에도 남깁니다.
@Injectable()
export class PaymentAlertService implements OnModuleInit {
  private readonly logger = new Logger(PaymentAlertService.name);

  constructor(
    private readonly configService: ConfigService,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  onModuleInit(): void {
    // 솔라피 발신번호가 없으면 문자 발송이 콘솔 로그로 대체됩니다. 관리자 알림뿐 아니라 고객
    // 문자(가상계좌 계좌 안내, 입금 확인)도 전부 나가지 않으므로 기동 시 분명히 알립니다.
    const smsReady = [
      'notification.solapiApiKey',
      'notification.solapiApiSecret',
      'notification.solapiSenderPhone',
    ].every((key) => Boolean(this.configService.get<string>(key)));
    if (!smsReady) {
      this.logger.error(
        '문자 발송 설정(SOLAPI_API_KEY/SOLAPI_API_SECRET/SOLAPI_SENDER_PHONE)이 비어 있어 문자가 실제로 발송되지 않습니다. 고객 계좌 안내·입금 확인 문자와 관리자 알림 문자가 모두 로그로만 남습니다.',
      );
    }
    if (this.adminEmails().length === 0 && this.adminPhones().length === 0) {
      this.logger.error(
        '결제 이상 알림을 받을 관리자 연락처가 없습니다. ADMIN_EMAILS 또는 ADMIN_ALERT_PHONES를 설정해주세요.',
      );
    } else if (this.adminPhones().length === 0) {
      this.logger.warn(
        '결제 이상 알림이 메일로만 갑니다. 메일 설정이 틀리면 알림이 사라지므로 ADMIN_ALERT_PHONES도 설정하는 것을 권장합니다.',
      );
    }
  }

  notifyAdmins(title: string, detail: string): void {
    this.logger.error(`${title} — ${detail}`);
    Sentry.captureMessage(`[결제] ${title}: ${detail}`, 'error');
    for (const adminEmail of this.adminEmails()) {
      void this.emailService
        .send(adminEmail, `[Gumato] 결제 확인 필요: ${title}`, detail)
        .catch((error) => Sentry.captureException(error));
    }
    for (const phone of this.adminPhones()) {
      void this.notificationService
        .send(phone, `[Gumato 결제 확인 필요] ${title}: ${detail}`)
        .catch((error) => Sentry.captureException(error));
    }
  }

  private adminEmails(): string[] {
    return this.configService.get<string[]>('admin.adminEmails') ?? [];
  }

  private adminPhones(): string[] {
    return this.configService.get<string[]>('payment.adminAlertPhones') ?? [];
  }
}
