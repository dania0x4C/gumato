import Link from 'next/link';
import { APP_NAME, BUSINESS_INFO } from '@/lib/constants';

export function Footer(): JSX.Element {
  return (
    <footer className="border-t border-gray-200 py-8 text-xs text-gray-500">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4">
        <nav className="flex gap-4">
          <Link href="/faq" className="underline">
            자주 묻는 질문
          </Link>
          <Link href="/terms" className="underline">
            이용약관
          </Link>
          <Link href="/privacy" className="underline">
            개인정보처리방침
          </Link>
          <Link href="/refund-policy" className="underline">
            환불정책
          </Link>
        </nav>
        <p>
          {BUSINESS_INFO.companyName} · 대표 {BUSINESS_INFO.representativeName} · 사업자등록번호{' '}
          {BUSINESS_INFO.businessRegistrationNumber} · 통신판매업신고 {BUSINESS_INFO.mailOrderRegistrationNumber}
        </p>
        <p>
          {BUSINESS_INFO.address} · {BUSINESS_INFO.phone} · {BUSINESS_INFO.email}
        </p>
        <p>
          &copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
