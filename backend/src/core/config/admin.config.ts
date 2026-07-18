export interface AdminConfig {
  adminEmails: string[];
  // ADMIN_EMAILS에 속한 이메일이라도 이 토큰까지 함께 보내야 가입 즉시 ADMIN으로
  // 승격됩니다. 비어있으면(기본값) 자동 승격 자체가 꺼져서, ADMIN_EMAILS로 가입해도
  // 항상 CUSTOMER로 가입되고 기존 관리자가 직접 승격시켜야 합니다.
  adminBootstrapToken: string;
}

export const adminConfig = (): { admin: AdminConfig } => ({
  admin: {
    adminEmails: (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
    adminBootstrapToken: process.env.ADMIN_BOOTSTRAP_TOKEN ?? '',
  },
});
