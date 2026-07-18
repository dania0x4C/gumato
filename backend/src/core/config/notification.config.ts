export interface NotificationConfig {
  solapiApiKey: string;
  solapiApiSecret: string;
  // 솔라피에 사전 등록(발신번호 사전등록제)된 발신번호여야 발송이 허용됩니다.
  solapiSenderPhone: string;
}

export const notificationConfig = (): { notification: NotificationConfig } => ({
  notification: {
    solapiApiKey: process.env.SOLAPI_API_KEY ?? '',
    solapiApiSecret: process.env.SOLAPI_API_SECRET ?? '',
    solapiSenderPhone: process.env.SOLAPI_SENDER_PHONE ?? '',
  },
});
