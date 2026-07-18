export interface NotificationConfig {
  solapiApiKey: string;
  solapiApiSecret: string;
  // 솔라피에 사전 등록(발신번호 사전등록제)된 발신번호여야 발송이 허용됩니다.
  solapiSenderPhone: string;
  // 카카오 비즈니스채널의 발신프로필 ID. 카카오 비즈니스채널 관리자센터에서 발급받습니다.
  solapiKakaoPfId: string;
  // 솔라피에서 사전 승인받은 알림톡 템플릿 ID.
  solapiKakaoTemplateId: string;
  // 위 템플릿 안에서 메시지 본문이 들어갈 변수명(템플릿 내 #{변수명} 표기와 일치해야 함).
  solapiKakaoVariableName: string;
}

export const notificationConfig = (): { notification: NotificationConfig } => ({
  notification: {
    solapiApiKey: process.env.SOLAPI_API_KEY ?? '',
    solapiApiSecret: process.env.SOLAPI_API_SECRET ?? '',
    solapiSenderPhone: process.env.SOLAPI_SENDER_PHONE ?? '',
    solapiKakaoPfId: process.env.SOLAPI_KAKAO_PF_ID ?? '',
    solapiKakaoTemplateId: process.env.SOLAPI_KAKAO_TEMPLATE_ID ?? '',
    solapiKakaoVariableName: process.env.SOLAPI_KAKAO_VARIABLE_NAME ?? 'message',
  },
});
