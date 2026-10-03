'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { ProductImage } from '@/components/product-image';
import type { Product, ProductOption } from '@/lib/products';
import { LoginRequired } from '@/components/login-required';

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
      <LoginRequired description="로그인하면 찜한 상품을 모아볼 수 있어요." />
    );
  }

  return (
    <div>
      <h1 className="page-title mb-6">찜한 상품</h1>
      {error && <p className="error-text mb-4">{error}</p>}
      {addToCartNotice && <p className="mb-4 text-sm font-semibold text-accent-600">{addToCartNotice}</p>}
      {isLoading ? (
        <p className="empty-state">불러오는 중...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>아직 찜한 상품이 없어요.</p>
          <Link href="/" className="btn btn-md btn-primary mt-4">
            상품 보러 가기
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-8">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/products/${item.productId}`} className="block">
                <div className="mb-3 overflow-hidden rounded-xl bg-gray-100">
                  <ProductImage
                    src={item.imageUrl}
                    alt={item.productName}
                    className="aspect-square w-full object-cover mix-blend-multiply"
                  />
                </div>
                <p className="truncate text-base font-semibold">
                  {item.productName}
                  {!item.isActive && <span className="ml-1 text-xs text-gray-400">(판매중지)</span>}
                </p>
                <p className="price tabular mt-0.5 text-lg">{item.price.toLocaleString()}원</p>
              </Link>
              <button
                type="button"
                onClick={() => void handleAddToCart(item)}
                disabled={!canQuickAdd(item) || addingId === item.id}
                className="btn btn-md btn-outline mt-3 w-full"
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
                className="btn-ghost mt-2"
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
