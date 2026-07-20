export interface EmailConfig {
  // 발송에 사용할 Gmail 계정입니다. 2단계 인증을 켠 뒤 발급받은 "앱 비밀번호"를
  // gmailAppPassword에 사용해야 합니다(일반 로그인 비밀번호는 SMTP 인증에 쓸 수 없음).
  gmailUser: string;
  gmailAppPassword: string;
  // 비어있으면 gmailUser를 발신 주소로 사용합니다.
  fromAddress: string;
}

export const emailConfig = (): { email: EmailConfig } => ({
  email: {
    gmailUser: process.env.GMAIL_USER ?? '',
    gmailAppPassword: process.env.GMAIL_APP_PASSWORD ?? '',
    fromAddress: process.env.EMAIL_FROM_ADDRESS ?? '',
  },
});
