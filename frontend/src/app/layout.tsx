import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/constants';
import './globals.css';

export const metadata: Metadata = {
  title: APP_NAME,
  description: '농산물 직거래 커머스 플랫폼',
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
