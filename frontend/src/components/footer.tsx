import Link from 'next/link';
import { APP_NAME, BUSINESS_INFO } from '@/lib/constants';

export function Footer(): JSX.Element {
  return (
    <footer className="shop-px mt-12 bg-gray-50 pb-10 pt-8 text-[12px] leading-relaxed text-gray-500">
      <p className="text-base font-black tracking-tighter text-gray-400">{APP_NAME}</p>
      <nav className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13px] font-semibold text-gray-700">
        <Link href="/terms">이용약관</Link>
        <Link href="/privacy" className="text-gray-900">
          개인정보처리방침
        </Link>
        <Link href="/refund-policy">환불정책</Link>
        <Link href="/faq">자주 묻는 질문</Link>
      </nav>
      <div className="mt-4 flex flex-col gap-0.5">
        <p>
          상호 {BUSINESS_INFO.companyName} · 대표 {BUSINESS_INFO.representativeName}
        </p>
        <p>
          사업자등록번호 {BUSINESS_INFO.businessRegistrationNumber} · 통신판매업신고{' '}
          {BUSINESS_INFO.mailOrderRegistrationNumber}
        </p>
        <p>{BUSINESS_INFO.address}</p>
        <p>
          {BUSINESS_INFO.phone} · {BUSINESS_INFO.email}
        </p>
      </div>
      <p className="mt-4 text-gray-400">
        &copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.
      </p>
    </footer>
  );
}
