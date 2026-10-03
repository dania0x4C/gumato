'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { APP_NAME, FREE_SHIPPING_THRESHOLD } from '@/lib/constants';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';
import { BagIcon, ChevronRightIcon, CloseIcon, MenuIcon, SearchIcon } from '@/components/icons';

export function Header(): JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const itemCount = useCartStore((state) =>
    state.items.reduce((sum, item) => sum + item.quantity, 0),
  );
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(FREE_SHIPPING_THRESHOLD);
  // localStorage에서 장바구니를 복원하기 전까지는 항상 0으로 보여서, 실제 담긴
  // 개수가 있어도 새로고침 직후 잠깐 배지가 사라졌다 나타나는 깜빡임이 있었습니다.
  // zustand의 실제 복원 완료 시점을 구독해서, 복원이 끝나기 전까지는 숫자를 표시하지 않습니다.
  // (서버 사이드 프리렌더링 시에는 persist 확장 자체가 없을 수 있어 항상 optional chaining으로 접근합니다.)
  const [hasHydrated, setHasHydrated] = useState(() => useCartStore.persist?.hasHydrated() ?? true);
  useEffect(() => {
    if (!useCartStore.persist) {
      return;
    }
    // onFinishHydration은 "다음" 복원 완료 시점만 알려주므로, 이 컴포넌트가 마운트되기
    // 전에 이미 복원이 끝났다면 별도로 즉시 반영해줘야 합니다.
    if (useCartStore.persist.hasHydrated()) {
      setHasHydrated(true);
      return;
    }
    return useCartStore.persist.onFinishHydration(() => setHasHydrated(true));
  }, []);

  // 상단 띠의 무료배송 기준은 관리자가 사이트 설정에서 바꿀 수 있어 서버 값을 씁니다.
  useEffect(() => {
    apiClient
      .get<{ freeShippingThreshold: number }>('/api/settings')
      .then((response) => setFreeShippingThreshold(response.data.freeShippingThreshold))
      .catch(() => undefined);
  }, []);

  // 페이지를 이동하면 열려 있던 메뉴/검색창을 닫습니다.
  useEffect(() => {
    setIsMenuOpen(false);
    setIsSearchOpen(false);
  }, [pathname]);

  // httpOnly 쿠키는 JS(document.cookie)로 지울 수 없어, 서버에 로그아웃을 요청해
  // Set-Cookie로 즉시 만료시켜야 합니다. 요청이 실패해도(네트워크 오류 등) 화면상
  // 로그인 상태는 항상 정리합니다.
  const handleLogout = async (): Promise<void> => {
    try {
      await apiClient.post('/api/auth/logout');
    } finally {
      clearAuth();
      setIsMenuOpen(false);
    }
  };

  const handleSearch = (event: React.FormEvent): void => {
    event.preventDefault();
    const keyword = searchText.trim();
    router.push(keyword ? `/?search=${encodeURIComponent(keyword)}` : '/');
    setIsSearchOpen(false);
  };

  const cartHref = user ? '/my-page' : '/guest-order';
  const orderLookupHref = user ? '/order-history' : '/guest-order-lookup';
  const mainTabs = [
    { href: '/', label: '상품', isActive: pathname === '/' || pathname.startsWith('/products') },
    { href: orderLookupHref, label: '주문조회', isActive: pathname === orderLookupHref },
    { href: '/faq', label: '자주 묻는 질문', isActive: pathname === '/faq' },
    { href: '/inquiries', label: '1:1 문의', isActive: pathname === '/inquiries' },
  ];

  const menuLinks: Array<{ href: string; label: string }> = [
    { href: '/', label: '전체 상품' },
    ...(user
      ? [
          { href: '/my-page', label: '마이페이지 · 장바구니' },
          { href: '/order-history', label: '주문내역' },
          { href: '/wishlist', label: '찜한 상품' },
        ]
      : [
          { href: '/guest-order', label: '장바구니' },
          { href: '/guest-order-lookup', label: '비회원 주문조회' },
        ]),
    { href: '/inquiries', label: '1:1 문의' },
    { href: '/faq', label: '자주 묻는 질문' },
    { href: '/refund-policy', label: '환불정책' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white">
      <div className="flex h-9 items-center justify-center bg-brand-800 px-4 text-[13px] font-semibold text-white">
        <span>
          산지에서 바로 보내는 제철 농산물 ·{' '}
          <span className="text-brand-200">
            {freeShippingThreshold.toLocaleString()}원 이상 무료배송
          </span>
        </span>
      </div>

      <div className="shop-px flex h-14 items-center justify-between">
        {/* 로고는 브랜드 표시만 하고, 상품 목록으로 가는 길은 "상품" 탭으로 분리했습니다. */}
        <span className="text-[22px] font-black tracking-tighter text-brand-600">{APP_NAME}</span>
        <div className="flex items-center gap-1 text-brand-700">
          <button
            type="button"
            onClick={() => setIsSearchOpen((open) => !open)}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-brand-50"
            aria-label="상품 검색"
          >
            <SearchIcon className="h-6 w-6" />
          </button>
          <Link
            href={cartHref}
            className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-brand-50"
            aria-label="장바구니"
          >
            <BagIcon className="h-6 w-6" />
            {hasHydrated && itemCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-500 px-1 text-[11px] font-bold text-white">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setIsMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-brand-50"
            aria-label="메뉴 열기"
          >
            <MenuIcon className="h-6 w-6" />
          </button>
        </div>
      </div>

      {isSearchOpen && (
        <form onSubmit={handleSearch} className="shop-px flex gap-2 pb-3">
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="어떤 농산물을 찾으세요?"
            className="field"
            autoFocus
          />
          <button type="submit" className="btn btn-primary">
            검색
          </button>
        </form>
      )}

      <nav className="scrollbar-none shop-px flex gap-1 overflow-x-auto border-b border-gray-100 pb-3">
        {mainTabs.map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            className={`chip ${tab.isActive ? 'chip-on' : 'bg-transparent text-brand-700 hover:bg-brand-50'}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {isMenuOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="메뉴">
          <button
            type="button"
            className="absolute inset-0 bg-gray-900/40"
            onClick={() => setIsMenuOpen(false)}
            aria-label="메뉴 닫기"
          />
          <div className="absolute right-0 top-0 flex h-full w-[min(320px,86vw)] flex-col bg-white shadow-float">
            <div className="flex h-14 items-center justify-between px-5">
              <span className="text-lg font-black tracking-tighter text-brand-600">{APP_NAME}</span>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
                aria-label="메뉴 닫기"
              >
                <CloseIcon className="h-6 w-6" />
              </button>
            </div>
            <div className="mx-5 mb-4 rounded-2xl bg-brand-50 p-4">
              {user ? (
                <>
                  <p className="text-base font-bold text-gray-900">{user.name}님, 반가워요</p>
                  <div className="mt-3 flex gap-2">
                    {user.role === 'ADMIN' && (
                      <Link href="/dashboard" className="btn btn-sm btn-primary">
                        관리자
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="btn btn-sm bg-white text-gray-600 hover:bg-gray-100"
                    >
                      로그아웃
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-base font-bold text-gray-900">로그인하고 주문내역을 편하게</p>
                  <div className="mt-3 flex gap-2">
                    <Link href="/login" className="btn btn-sm btn-primary">
                      로그인
                    </Link>
                    <Link href="/login?mode=register" className="btn btn-sm bg-white text-brand-700">
                      회원가입
                    </Link>
                  </div>
                </>
              )}
            </div>
            <nav className="flex flex-col px-2">
              {menuLinks.map((link) => (
                <Link
                  key={link.href + link.label}
                  href={link.href}
                  className="flex h-12 items-center justify-between rounded-xl px-3 text-[15px] font-semibold text-gray-800 hover:bg-gray-50"
                >
                  {link.label}
                  <ChevronRightIcon className="h-4 w-4 text-gray-400" />
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
