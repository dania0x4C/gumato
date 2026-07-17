export interface AppConfig {
  nodeEnv: string;
  port: number;
  frontendUrl: string;
  trustProxy: boolean;
}

export const appConfig = (): { app: AppConfig } => ({
  app: {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3001',
    // nginx/ALB/Cloudflare 등 리버스 프록시 뒤에 배포할 때만 true로 설정하세요.
    // 프록시 없이 직접 노출된 상태에서 true로 두면 X-Forwarded-For 헤더를
    // 공격자가 위조해 rate limiting을 우회할 수 있습니다.
    trustProxy: process.env.TRUST_PROXY === 'true',
  },
});
