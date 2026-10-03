'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { HeartIcon } from '@/components/icons';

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
    // 이 상품 하나의 찜 여부만 필요하므로, 위시리스트 전체 목록 대신 단건 확인 API를 씁니다.
    apiClient
      .get<{ wishlisted: boolean }>(`/api/wishlist/${productId}`)
      .then((response) => setWishlisted(response.data.wishlisted))
      .finally(() => setIsChecking(false));
  }, [user, productId]);

  if (!user) {
    return (
      <Link
        href="/login"
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded border border-gray-200 text-gray-400 hover:text-gray-600"
        aria-label="찜하기 (로그인 필요)"
        title="로그인하고 찜하기"
      >
        <HeartIcon className="h-6 w-6" />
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
      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded border ${
        wishlisted ? 'border-red-200 bg-red-50 text-red-500' : 'border-gray-200 text-gray-400 hover:text-gray-600'
      }`}
      aria-label={wishlisted ? '찜 해제' : '찜하기'}
      aria-pressed={wishlisted}
    >
      <HeartIcon className="h-6 w-6" filled={wishlisted} />
    </button>
  );
}
