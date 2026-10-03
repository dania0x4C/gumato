import type { Metadata, Viewport } from 'next';
import { APP_NAME, SITE_URL } from '@/lib/constants';
// 글꼴은 CSP(font-src 'self') 때문에 외부 CDN 대신 패키지에서 직접 서빙합니다. 동적 서브셋이라
// 화면에 실제로 쓰인 글자 범위의 파일만 내려받습니다.
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './globals.css';

const DESCRIPTION = '산지 농가에서 소비자에게 바로 배송하는 신선 농산물 직거래 플랫폼, ' + APP_NAME;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: APP_NAME,
    title: APP_NAME,
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary',
    title: APP_NAME,
    description: DESCRIPTION,
  },
};

// viewportFit: 'cover'여야 아이폰 하단 홈 바 영역(safe-area-inset)을 CSS에서 계산할 수 있습니다.
// 확대(핀치 줌)는 접근성을 위해 막지 않습니다.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1E7548',
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
