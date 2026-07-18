import { withSentryConfig } from '@sentry/nextjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
};

export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // 소스맵 업로드는 인증 토큰(SENTRY_AUTH_TOKEN)이 있을 때만 의미가 있습니다.
  // 없으면(로컬 빌드 등) 업로드를 건너뛰어 조용히 빌드가 끝나도록 합니다.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
