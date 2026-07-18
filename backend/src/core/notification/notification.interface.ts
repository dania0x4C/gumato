// 카카오 알림톡(우선)과 문자(SMS)는 모두 솔라피(https://solapi.com) API로 발송됩니다.
// 카카오 알림톡은 발신프로필(pfId)/템플릿(templateId) 등록이 필요해 값이 없으면 SMS로,
// SMS API 키가 없으면 콘솔 로그로 자동 대체됩니다. (notification.module.ts 참고)
export const NOTIFICATION_SERVICE = 'NOTIFICATION_SERVICE';

export interface NotificationService {
  send(to: string, message: string): Promise<void>;
}
