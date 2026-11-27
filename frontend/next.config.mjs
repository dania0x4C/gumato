import { withSentryConfig } from '@sentry/nextjs';

// 백엔드(NestJS)는 Helmet으로 보안 헤더를 붙이지만, 프론트엔드(Next.js) 응답에는
// 지금까지 CSP/클릭재킹 방지 등 어떤 보안 헤더도 없었습니다. JWT를 localStorage에 저장하는
// 구조라 XSS가 하나라도 뚫리면 토큰이 그대로 새는데, 이 헤더들이 그 상황에서 실제로
// 스크립트/프레임 삽입을 막아주는 마지막 방어선 역할을 합니다.
// script/frame-src에 나이스페이먼츠 결제창 도메인(*.nicepay.co.kr)을 허용해야 결제가 동작합니다.
// connect-src에는 백엔드 API 도메인(NEXT_PUBLIC_API_BASE_URL, 프론트와 다른 origin일 수
// 있음)을 반드시 포함해야 합니다 — 빠뜨리면 상품 목록/주문 등 모든 API 호출이 막힙니다.
// 관리자 이미지 업로드는 브라우저가 presigned URL로 스토리지(S3/R2/Oracle Object
// Storage)에 직접 PUT하므로, 그 origin도 connect-src에 없으면 CSP가 업로드 요청 자체를
// 막아버립니다(백엔드 CORS 설정과는 별개의 방어선이라 둘 다 필요).
const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
const storageOrigin = process.env.NEXT_PUBLIC_STORAGE_ORIGIN ?? '';
// Next.js 개발 모드(next dev)의 Fast Refresh(자동 새로고침)는 내부적으로 eval()을 씁니다.
// 운영 빌드(next build)는 eval을 쓰지 않으므로, 개발 모드에서만 'unsafe-eval'을 허용해
// 로컬 개발 시 페이지의 자바스크립트 전체가 CSP에 막혀 죽는 문제를 없애면서도 운영
// 환경의 보안 수준은 그대로 유지합니다.
const isDev = process.env.NODE_ENV !== 'production';
const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js가 하이드레이션에 인라인 스크립트를 쓰기 때문에 'unsafe-inline'이 필요합니다.
  // 다음(카카오) 우편번호 서비스는 별도 API 키 없이 쓰는 대신, 이 스크립트 도메인을
  // 직접 허용해야 합니다 — 없으면 API 키 문제가 아니라 CSP가 스크립트 로드 자체를
  // 막아 주소검색 버튼을 눌러도 아무 반응이 없습니다.
  // 다음 우편번호 서비스는 t1.daumcdn.net 외에 ssl.daumcdn.net에서도 스크립트/리소스를
  // 불러올 수 있어(팝업 내부에서 추가로 로드하는 리소스 포함) 도메인 전체(*.daumcdn.net)를 허용합니다.
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ''}https://*.nicepay.co.kr https://*.kakaocdn.net https://*.daumcdn.net`,
  "style-src 'self' 'unsafe-inline' https://*.nicepay.co.kr https://*.kakaocdn.net https://*.daumcdn.net",
  // 상품 이미지가 S3/R2/Oracle Object Storage 등 배포 환경마다 다른 도메인일 수 있어 https 전체를 허용합니다.
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiBaseUrl} ${storageOrigin} https://*.nicepay.co.kr https://*.sentry.io https://*.ingest.sentry.io https://*.kakaocdn.net https://*.daumcdn.net`,
  // 다음 우편번호 서비스의 실제 팝업 주소가 postcode.map.daum.net이 아니라
  // postcode.map.kakao.com으로 이전되어 있어(카카오로 도메인 통합), *.daum.net과
  // *.kakao.com 둘 다 허용해야 합니다. 다음 우편번호 스크립트는 팝업 URL을 페이지
  // 프로토콜에 맞춰 만드는데, 로컬 개발은 http://localhost라 http://로 여는 시도가
  // 생깁니다(운영은 https라 문제 없음) — 개발 모드에서만 http:// 도메인도 허용합니다.
  `frame-src https://*.nicepay.co.kr https://*.daum.net https://*.kakao.com${isDev ? ' http://*.daum.net http://*.kakao.com' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // 소스맵 업로드는 인증 토큰(SENTRY_AUTH_TOKEN)이 있을 때만 의미가 있습니다.
  // 없으면(로컬 빌드 등) 업로드를 건너뛰어 조용히 빌드가 끝나도록 합니다.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
