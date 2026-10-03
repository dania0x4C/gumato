'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { APP_NAME } from '@/lib/constants';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';

export function Header(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const itemCount = useCartStore((state) =>
    state.items.reduce((sum, item) => sum + item.quantity, 0),
  );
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

  // httpOnly 쿠키는 JS(document.cookie)로 지울 수 없어, 서버에 로그아웃을 요청해
  // Set-Cookie로 즉시 만료시켜야 합니다. 요청이 실패해도(네트워크 오류 등) 화면상
  // 로그인 상태는 항상 정리합니다.
  const handleLogout = async (): Promise<void> => {
    try {
      await apiClient.post('/api/auth/logout');
    } finally {
      clearAuth();
    }
  };

  return (
    <header className="border-b border-gray-200">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        {/* 로고는 브랜드 표시만 하고, 상품 목록으로 가는 길은 "상품" 탭으로 분리했습니다. */}
        <span className="text-lg font-bold text-brand-700">{APP_NAME}</span>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/">상품</Link>
          <Link href="/faq">자주 묻는 질문</Link>
          <Link href="/inquiries">1:1 문의</Link>
          <Link href={user ? '/my-page' : '/guest-order'}>
            장바구니{hasHydrated && itemCount > 0 ? ` (${itemCount})` : ''}
          </Link>
          {user ? (
            <>
              {user.role === 'ADMIN' && (
                <Link href="/dashboard" className="font-medium text-brand-700">
                  관리자
                </Link>
              )}
              <Link href="/wishlist">찜한 상품</Link>
              <Link href="/my-page">{user.name}님</Link>
              <button type="button" onClick={() => void handleLogout()} className="text-gray-500">
                로그아웃
              </button>
            </>
          ) : (
            <Link href="/login">로그인</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
