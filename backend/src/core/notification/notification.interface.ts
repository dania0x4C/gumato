// 카카오톡 알림톡 / 문자(SMS) 등 실제 발송 채널은 각각 비즈니스 계정과 API 키가 필요합니다.
// 지금은 콘솔 로그로 대체해두고, 계약 후 이 인터페이스를 구현하는 새 서비스로 교체하면 됩니다.
// (예: 알리고, NHN Cloud SENS, 솔라피 등의 SMS API / 카카오 비즈니스채널 알림톡 API)
export const NOTIFICATION_SERVICE = 'NOTIFICATION_SERVICE';

export interface NotificationService {
  send(to: string, message: string): Promise<void>;
}
