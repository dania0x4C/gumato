'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';

interface WishlistItem {
  productId: string;
}

export function WishlistButton({ productId }: { productId: string }): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const [wishlisted, setWishlisted] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!user) {
      setIsChecking(false);
      return;
    }
    apiClient
      .get<WishlistItem[]>('/api/wishlist')
      .then((response) => setWishlisted(response.data.some((item) => item.productId === productId)))
      .finally(() => setIsChecking(false));
  }, [user, productId]);

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center gap-1 rounded border border-gray-300 px-3 py-2 text-sm text-gray-600"
      >
        ♡ 찜하기 (로그인 필요)
      </Link>
    );
  }

  const handleToggle = async (): Promise<void> => {
    if (isSubmitting || isChecking) {
      return;
    }
    setIsSubmitting(true);
    try {
      if (wishlisted) {
        await apiClient.delete(`/api/wishlist/${productId}`);
        setWishlisted(false);
      } else {
        await apiClient.post(`/api/wishlist/${productId}`);
        setWishlisted(true);
      }
    } catch {
      // 찜 토글은 부가 기능이라, 실패해도 별도 에러 메시지 없이 상태만 원래대로 둡니다.
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isChecking || isSubmitting}
      className={`inline-flex items-center gap-1 rounded border px-3 py-2 text-sm ${
        wishlisted
          ? 'border-brand-300 bg-brand-50 text-brand-700'
          : 'border-gray-300 text-gray-600'
      }`}
    >
      {wishlisted ? '♥ 찜한 상품' : '♡ 찜하기'}
    </button>
  );
}
