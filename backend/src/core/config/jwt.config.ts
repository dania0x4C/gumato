export interface JwtConfig {
  secret: string;
  expiresIn: string;
}

export const jwtConfig = (): { jwt: JwtConfig } => ({
  jwt: {
    secret: process.env.JWT_SECRET ?? 'change-me',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
  },
});
