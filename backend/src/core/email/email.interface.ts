// 비밀번호 재설정 링크, 관리자 재고부족 알림처럼 "이메일 주소"로 보내야 하는 알림 채널입니다.
// SMS/카카오톡 알림톡(NotificationService)은 전화번호 채널이라 이메일 발송에는 쓸 수 없어 분리합니다.
export const EMAIL_SERVICE = 'EMAIL_SERVICE';

export interface EmailService {
  send(to: string, subject: string, body: string): Promise<void>;
}
