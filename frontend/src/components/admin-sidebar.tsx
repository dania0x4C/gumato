'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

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
    <aside className="w-full shrink-0 border-b border-gray-200 p-4 md:w-56 md:border-b-0 md:border-r">
      <p className="mb-2 text-sm font-bold text-gray-500 md:mb-4">관리자</p>
      {/* 모바일에서는 사이드바가 고정폭이면 본문을 다 가려버려서, 가로 스크롤 가능한
          탭 형태로 바꾸고, md 이상에서만 세로 사이드바로 보여줍니다. */}
      <nav className="flex gap-1 overflow-x-auto md:flex-col">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded px-3 py-2 text-sm ${
                isActive ? 'bg-brand-50 text-brand-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/"
          className="whitespace-nowrap rounded px-3 py-2 text-sm text-gray-400 hover:bg-gray-50 md:mt-4 md:border-t md:border-gray-200 md:pt-4"
        >
          쇼핑몰로 돌아가기
        </Link>
      </nav>
    </aside>
  );
}
