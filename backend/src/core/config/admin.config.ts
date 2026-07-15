export interface AdminConfig {
  adminEmails: string[];
}

export const adminConfig = (): { admin: AdminConfig } => ({
  admin: {
    adminEmails: (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  },
});
