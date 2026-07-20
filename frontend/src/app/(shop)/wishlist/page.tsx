'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { ProductImage } from '@/components/product-image';
import type { Product, ProductOption } from '@/lib/products';

interface WishlistItem {
  id: string;
  productId: string;
  productName: string;
  price: number;
  imageUrl: string | null;
  isActive: boolean;
  inStock: boolean;
  maxOrderQuantity: number;
  options: ProductOption[];
  createdAt: string;
}

// 옵션이 있는 상품은 재고 있는 옵션 중 하나를 대표로 담습니다. 여러 옵션 중 무엇을
// 담을지 고르게 하려면 상품 상세로 이동해야 하므로, "바로담기"는 그 수고를 줄이는
// 용도로 첫 재고 있는 옵션을 자동 선택합니다.
const resolveQuickAddOption = (item: WishlistItem): ProductOption | undefined =>
  item.options.find((option) => option.inStock);

const canQuickAdd = (item: WishlistItem): boolean =>
  item.isActive && (item.options.length > 0 ? item.options.some((option) => option.inStock) : item.inStock);

export default function WishlistPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const addItem = useCartStore((state) => state.addItem);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addToCartNotice, setAddToCartNotice] = useState<string | null>(null);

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

  // 찜 목록을 불러온 뒤 시간이 지나거나 다른 사람이 먼저 담아가면, 화면에 표시된
  // 재고가 실제와 다를 수 있습니다. "바로담기"를 누르는 순간 최신 재고를 다시 확인해서,
  // 그 사이 품절됐다면 담지 않습니다(상품 상세와 달리 여기서는 수량이 항상 1이라
  // "줄어든 만큼만 담기"는 해당하지 않고, 있다/없다만 다시 확인하면 됩니다).
  const handleAddToCart = async (item: WishlistItem): Promise<void> => {
    if (!canQuickAdd(item) || addingId) {
      return;
    }
    setAddToCartNotice(null);
    setAddingId(item.id);
    try {
      const { data: freshProduct } = await apiClient.get<Product>(`/api/products/${item.productId}`);
      const hasOptions = freshProduct.options.length > 0;
      const freshOption = hasOptions
        ? freshProduct.options.find((option) => option.inStock)
        : undefined;
      const freshInStock = hasOptions ? Boolean(freshOption) : freshProduct.inStock;

      if (!freshInStock) {
        setAddToCartNotice(`${item.productName} — 방금 품절되었어요.`);
        return;
      }

      addItem({
        productId: item.productId,
        productOptionId: freshOption?.id,
        name: item.productName,
        optionName: freshOption?.name,
        price: freshOption ? freshOption.price : freshProduct.price,
        quantity: 1,
      });
      setAddedIds((current) => new Set(current).add(item.id));
      setTimeout(() => {
        setAddedIds((current) => {
          const next = new Set(current);
          next.delete(item.id);
          return next;
        });
      }, 1500);
    } catch (err) {
      setAddToCartNotice(getErrorMessage(err, `${item.productName}의 재고를 확인하지 못했어요.`));
    } finally {
      setAddingId(null);
    }
  };

  if (!user) {
    return (
      <div>
        <p className="mb-4 text-gray-600">로그인 후 이용할 수 있는 페이지입니다.</p>
        <div className="flex gap-3">
          <Link href="/login" className="text-brand-700 underline">
            로그인 하러 가기
          </Link>
          <Link href="/login?mode=register" className="text-gray-500 underline">
            회원가입 하러 가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">찜한 상품</h1>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      {addToCartNotice && <p className="mb-4 text-sm text-amber-600">{addToCartNotice}</p>}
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
                onClick={() => void handleAddToCart(item)}
                disabled={!canQuickAdd(item) || addingId === item.id}
                className="mt-2 w-full rounded bg-brand-600 py-1.5 text-xs font-medium text-white disabled:bg-gray-300"
              >
                {!canQuickAdd(item)
                  ? '품절'
                  : addingId === item.id
                    ? '확인 중...'
                    : addedIds.has(item.id)
                      ? '담았습니다'
                      : '장바구니 담기'}
              </button>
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
