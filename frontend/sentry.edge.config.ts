import * as Sentry from '@sentry/nextjs';

// SENTRY_DSN이 없으면(로컬 개발 등) 아무 것도 하지 않습니다.
const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  });
}
