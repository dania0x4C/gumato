'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { ProductImage } from '@/components/product-image';

interface WishlistItem {
  id: string;
  productId: string;
  productName: string;
  price: number;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: string;
}

export default function WishlistPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWishlist = (): void => {
    if (!user) {
      return;
    }
    setIsLoading(true);
    apiClient
      .get<WishlistItem[]>('/api/wishlist')
      .then((response) => setItems(response.data))
      .finally(() => setIsLoading(false));
  };

  useEffect(loadWishlist, [user]);

  const handleRemove = async (productId: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.delete(`/api/wishlist/${productId}`);
      setItems((current) => current.filter((item) => item.productId !== productId));
    } catch (err) {
      setError(getErrorMessage(err, '찜 해제에 실패했습니다.'));
    }
  };

  if (!user) {
    return (
      <div>
        <p className="mb-4 text-gray-600">로그인 후 이용할 수 있는 페이지입니다.</p>
        <Link href="/login" className="text-brand-700 underline">
          로그인 하러 가기
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">찜한 상품</h1>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      {isLoading ? (
        <p className="text-sm text-gray-500">불러오는 중...</p>
      ) : items.length === 0 ? (
        <div>
          <p className="mb-4 text-sm text-gray-500">아직 찜한 상품이 없습니다.</p>
          <Link href="/" className="text-brand-700 underline">
            상품 보러 가기
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="rounded border border-gray-200 p-2">
              <Link href={`/products/${item.productId}`} className="block">
                <ProductImage
                  src={item.imageUrl}
                  alt={item.productName}
                  className="mb-2 aspect-square w-full rounded object-cover"
                />
                <p className="truncate text-sm font-medium">
                  {item.productName}
                  {!item.isActive && <span className="ml-1 text-xs text-gray-400">(판매중지)</span>}
                </p>
                <p className="text-sm text-brand-700">{item.price.toLocaleString()}원</p>
              </Link>
              <button
                type="button"
                onClick={() => handleRemove(item.productId)}
                className="mt-2 text-xs text-gray-400 underline"
              >
                찜 해제
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
