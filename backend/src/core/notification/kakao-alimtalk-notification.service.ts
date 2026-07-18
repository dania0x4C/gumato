import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationService } from './notification.interface';
import { SolapiNotificationService } from './solapi-notification.service';
import { SOLAPI_MESSAGE_ENDPOINT, buildSolapiAuthorizationHeader } from './solapi-auth.util';
import { redactPii } from '../redact-pii.util';

// 카카오 알림톡은 사전 승인된 템플릿으로만 발송할 수 있어, 자유 문구를 그대로 보낼 수 없습니다.
// 그래서 템플릿에 본문 전체가 들어갈 변수 하나(#{변수명})만 두는 것을 전제로 합니다.
// https://developers.solapi.com (카카오 > 발송 > 알림톡)
@Injectable()
export class KakaoAlimtalkNotificationService implements NotificationService {
  private readonly logger = new Logger('Notification');

  constructor(
    private readonly configService: ConfigService,
    // 알림톡 발신프로필/템플릿이 설정되지 않았을 때 SMS로 대체 발송합니다.
    private readonly fallback: SolapiNotificationService,
  ) {}

  async send(to: string, message: string): Promise<void> {
    const apiKey = this.configService.get<string>('notification.solapiApiKey');
    const apiSecret = this.configService.get<string>('notification.solapiApiSecret');
    const senderPhone = this.configService.get<string>('notification.solapiSenderPhone');
    const pfId = this.configService.get<string>('notification.solapiKakaoPfId');
    const templateId = this.configService.get<string>('notification.solapiKakaoTemplateId');
    const variableName = this.configService.get<string>('notification.solapiKakaoVariableName');

    if (!apiKey || !apiSecret || !senderPhone || !pfId || !templateId) {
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
          kakaoOptions: {
            pfId,
            templateId,
            variables: { [`#{${variableName}}`]: message },
            // 알림톡이 실패(미가입/차단 등)하면 솔라피가 자동으로 문자로 대체 발송합니다.
            disableSms: false,
          },
        },
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      // 에러 응답에 요청 내용(수신번호 등)이 그대로 에코될 수 있어 로그에 남기기 전에 가립니다.
      this.logger.error(`카카오 알림톡 발송 실패 (${response.status}): ${redactPii(body)}`);
      throw new Error('카카오 알림톡 발송에 실패했습니다.');
    }
  }
}
