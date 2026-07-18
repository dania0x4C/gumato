import * as Sentry from '@sentry/nextjs';

// Next.js가 서버/엣지 런타임 시작 시 자동으로 호출하는 훅입니다.
// https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

// 서버 컴포넌트/라우트 핸들러에서 발생한 오류를 Sentry로 보냅니다(DSN 미설정 시 no-op).
export const onRequestError = Sentry.captureRequestError;
