'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APP_NAME } from '@/lib/constants';

const NAV_ITEMS = [
  { href: '/dashboard', label: '대시보드' },
  { href: '/inventory', label: '상품/재고' },
  { href: '/orders', label: '주문/입금 확인' },
  { href: '/coupons', label: '쿠폰 관리' },
  { href: '/reviews', label: '리뷰 관리' },
  { href: '/inquiry-management', label: '1:1 문의 관리' },
  { href: '/restock-subscriptions', label: '재입고 알림 현황' },
  { href: '/users', label: '관리자 관리' },
  { href: '/settings', label: '사이트 설정' },
];

export function AdminSidebar(): JSX.Element {
  const pathname = usePathname();

  return (
    <aside className="w-full shrink-0 bg-gray-50 px-4 py-4 md:sticky md:top-0 md:h-screen md:w-60 md:px-5 md:py-8">
      <div className="mb-3 flex items-baseline gap-2 md:mb-8">
        <span className="text-xl font-black tracking-tighter text-brand-600">{APP_NAME}</span>
        <span className="text-xs font-bold text-gray-400">관리자</span>
      </div>
      {/* 모바일에서는 사이드바가 고정폭이면 본문을 다 가려버려서, 가로 스크롤 가능한
          탭 형태로 바꾸고, md 이상에서만 세로 사이드바로 보여줍니다. */}
      <nav className="scrollbar-none flex gap-1 overflow-x-auto md:flex-col">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex h-10 items-center whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors ${
                isActive ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/"
          className="flex h-10 items-center whitespace-nowrap rounded-md px-3 text-sm font-semibold text-gray-400 hover:bg-gray-100 md:mt-6"
        >
          쇼핑몰로 돌아가기
        </Link>
      </nav>
    </aside>
  );
}
