import { Module } from '@nestjs/common';
import { NOTIFICATION_SERVICE } from './notification.interface';
import { ConsoleNotificationService } from './console-notification.service';
import { SolapiNotificationService } from './solapi-notification.service';
import { KakaoAlimtalkNotificationService } from './kakao-alimtalk-notification.service';

// 카카오 알림톡(우선) → SMS(솔라피) → 콘솔 로그 순으로 대체되는 체인입니다.
// 각 단계는 상위 단계에 필요한 설정(발신프로필/템플릿, API 키 등)이 없을 때만 다음 단계로 넘어갑니다.
@Module({
  providers: [
    ConsoleNotificationService,
    SolapiNotificationService,
    { provide: NOTIFICATION_SERVICE, useClass: KakaoAlimtalkNotificationService },
  ],
  exports: [NOTIFICATION_SERVICE],
})
export class NotificationModule {}
