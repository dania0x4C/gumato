import * as Sentry from '@sentry/nestjs';

// main.ts의 다른 어떤 import보다도 먼저 실행되어야 Sentry의 자동 계측이 정상 동작합니다.
// DSN이 없으면(로컬 개발 등) 아무 것도 하지 않습니다.
const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? 'development',
    // 트랜잭션 추적은 일부만 샘플링합니다(전수 수집은 비용/성능 부담이 큼). 에러는 샘플링과
    // 무관하게 항상 100% 캡처됩니다.
    tracesSampleRate: 0.1,
  });
}
