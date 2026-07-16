'use client';

import Link from 'next/link';
import { APP_NAME } from '@/lib/constants';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';

export function Header(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const itemCount = useCartStore((state) =>
    state.items.reduce((sum, item) => sum + item.quantity, 0),
  );

  return (
    <header className="border-b border-gray-200">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Link href="/" className="text-lg font-bold text-brand-700">
          {APP_NAME}
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/products">상품</Link>
          <Link href="/my-page">
            장바구니{itemCount > 0 ? ` (${itemCount})` : ''}
          </Link>
          {user ? (
            <>
              {user.role === 'ADMIN' && (
                <Link href="/dashboard" className="font-medium text-brand-700">
                  관리자
                </Link>
              )}
              <Link href="/my-page">{user.name}님</Link>
              <button type="button" onClick={clearAuth} className="text-gray-500">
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
