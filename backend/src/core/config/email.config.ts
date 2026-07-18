export interface EmailConfig {
  resendApiKey: string;
  // Resend에서 도메인 인증을 마친 발신 주소여야 합니다 (예: no-reply@gumato.example).
  fromAddress: string;
}

export const emailConfig = (): { email: EmailConfig } => ({
  email: {
    resendApiKey: process.env.RESEND_API_KEY ?? '',
    fromAddress: process.env.EMAIL_FROM_ADDRESS ?? '',
  },
});
