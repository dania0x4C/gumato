'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCartStore } from '@/store/cart-store';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import type { Product } from '@/lib/products';

export function AddToCartButton({ product }: { product: Product }): JSX.Element {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const user = useAuthStore((state) => state.user);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [addToCartNotice, setAddToCartNotice] = useState<string | null>(null);
  // 첫 번째 옵션이 품절이어도 다른 옵션은 구매 가능할 수 있으므로,
  // 재고 있는 옵션을 우선 선택합니다. 전부 품절이면 첫 옵션을 기본값으로 둡니다.
  const [selectedOptionId, setSelectedOptionId] = useState(
    product.options.find((option) => option.inStock)?.id ?? product.options[0]?.id ?? '',
  );
  const [restockContact, setRestockContact] = useState('');
  const [restockSubmitted, setRestockSubmitted] = useState(false);
  const [restockError, setRestockError] = useState<string | null>(null);
  const [isSubmittingRestock, setIsSubmittingRestock] = useState(false);

  const selectedOption = product.options.find((option) => option.id === selectedOptionId);
  const hasOptions = product.options.length > 0;
  const inStock = hasOptions ? (selectedOption?.inStock ?? false) : product.inStock;
  const lowStock = hasOptions ? (selectedOption?.lowStock ?? false) : product.lowStock;
  // 정확한 재고 수는 노출하지 않되, 실제 재고를 넘는 수량은 애초에 담을 수 없도록
  // 서버가 계산해 내려주는 상한(min(재고, 99))으로 "+" 버튼을 막습니다.
  const maxQuantity = Math.max(1, hasOptions ? (selectedOption?.maxOrderQuantity ?? 1) : product.maxOrderQuantity);

  // 옵션을 바꿨는데 이전에 골라둔 수량이 새 옵션의 상한을 넘으면 맞춰서 줄입니다.
  useEffect(() => {
    setQuantity((current) => Math.min(current, maxQuantity));
  }, [maxQuantity]);

  // 옵션을 바꾸면 재입고 알림 신청 대상도 바뀌므로 이전 신청 완료 상태를 초기화합니다.
  useEffect(() => {
    setRestockSubmitted(false);
    setRestockError(null);
  }, [selectedOptionId]);

  // 상품 페이지를 열어둔 채 시간이 지나거나 다른 사람이 먼저 담아가면, 화면에 표시된
  // 재고가 실제와 다를 수 있습니다. "담기"를 누르는 순간 최신 재고를 다시 확인해서,
  // 그 사이 품절됐다면 담지 않고, 줄어들었다면 담을 수 있는 만큼만 담습니다. 최종
  // 검증은 어차피 결제 시점에 서버가 다시 하지만, 체크아웃까지 가서야 알게 되는
  // 것보다 담는 시점에 바로 알려주는 편이 낫습니다.
  // "바로 구매하기"도 같은 확인을 거쳐 장바구니에 담은 뒤 주문서로 이동합니다. 주문서는
  // 장바구니를 그대로 주문하므로, 이전에 담아둔 다른 상품도 함께 보이며 거기서 뺄 수 있습니다.
  const handleClick = async (mode: 'cart' | 'buy'): Promise<void> => {
    if (isAdding) {
      return;
    }
    setAddToCartNotice(null);
    setIsAdding(true);
    try {
      const { data: freshProduct } = await apiClient.get<Product>(`/api/products/${product.id}`);
      const freshOption = hasOptions
        ? freshProduct.options.find((option) => option.id === selectedOptionId)
        : undefined;
      const freshInStock = hasOptions ? (freshOption?.inStock ?? false) : freshProduct.inStock;
      const freshMaxQuantity = hasOptions
        ? (freshOption?.maxOrderQuantity ?? 0)
        : freshProduct.maxOrderQuantity;

      if (!freshInStock) {
        setAddToCartNotice('방금 품절되었어요. 다른 상품을 확인해주세요.');
        return;
      }

      const quantityToAdd = Math.min(quantity, freshMaxQuantity);
      if (quantityToAdd < quantity) {
        setQuantity(quantityToAdd);
        setAddToCartNotice(`재고가 줄어들어 ${quantityToAdd}개만 담았어요.`);
      }

      addItem({
        productId: product.id,
        productOptionId: selectedOption?.id,
        name: product.name,
        optionName: selectedOption?.name,
        price: selectedOption ? selectedOption.price : product.price,
        quantity: quantityToAdd,
      });
      if (mode === 'buy') {
        // 헤더의 장바구니 링크와 같은 기준입니다(회원은 마이페이지 주문서, 비회원은 비회원 주문서).
        router.push(user ? '/my-page' : '/guest-order');
        return;
      }
      setAdded(true);
      setTimeout(() => setAdded(false), 1500);
    } catch (err) {
      setAddToCartNotice(getErrorMessage(err, '재고 확인에 실패했습니다.'));
    } finally {
      setIsAdding(false);
    }
  };

  const handleRestockSubscribe = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!restockContact.trim() || isSubmittingRestock) {
      return;
    }
    setRestockError(null);
    setIsSubmittingRestock(true);
    try {
      await apiClient.post(`/api/products/${product.id}/restock-subscriptions`, {
        contact: restockContact.trim(),
        productOptionId: selectedOption?.id,
      });
      setRestockSubmitted(true);
    } catch (err) {
      setRestockError(getErrorMessage(err, '재입고 알림 신청에 실패했습니다.'));
    } finally {
      setIsSubmittingRestock(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {hasOptions && (
        <select
          value={selectedOptionId}
          onChange={(event) => setSelectedOptionId(event.target.value)}
          className="rounded border border-gray-300 px-3 py-2 text-sm"
        >
          {product.options.map((option) => (
            <option key={option.id} value={option.id} disabled={!option.inStock}>
              {option.name} - {option.price.toLocaleString()}원
              {!option.inStock ? ' (품절)' : option.lowStock ? ' (품절임박)' : ''}
            </option>
          ))}
        </select>
      )}

      {inStock && lowStock && (
        <p className="text-xs font-medium text-amber-600">품절임박 — 서둘러주세요!</p>
      )}

      {!inStock ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-gray-500">품절된 상품입니다.</p>
          {restockSubmitted ? (
            <p className="text-sm text-brand-700">
              확인 메시지를 보냈어요. 받으신 링크를 눌러야 신청이 완료돼요!
            </p>
          ) : (
            <form onSubmit={handleRestockSubscribe} className="flex gap-2">
              <input
                type="email"
                placeholder="이메일"
                value={restockContact}
                onChange={(event) => setRestockContact(event.target.value)}
                className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={isSubmittingRestock}
                className="whitespace-nowrap rounded border border-gray-300 px-3 py-2 text-sm disabled:text-gray-300"
              >
                {isSubmittingRestock ? '신청 중...' : '재입고 알림 신청'}
              </button>
            </form>
          )}
          {restockError && <p className="text-xs text-red-500">{restockError}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded border border-gray-300">
            <button
              type="button"
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              className="px-3 py-2 text-lg text-gray-500"
              aria-label="수량 감소"
            >
              −
            </button>
            <span className="w-10 text-center">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}
              disabled={quantity >= maxQuantity}
              className="px-3 py-2 text-lg text-gray-500 disabled:text-gray-300"
              aria-label="수량 증가"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleClick('cart')}
            disabled={isAdding}
            className="rounded border border-brand-600 px-6 py-3 font-medium text-brand-700 disabled:border-gray-300 disabled:text-gray-300"
          >
            {isAdding ? '확인 중...' : added ? '담았습니다' : '장바구니 담기'}
          </button>
          <button
            type="button"
            onClick={() => void handleClick('buy')}
            disabled={isAdding}
            className="rounded bg-brand-600 px-6 py-3 font-medium text-white disabled:bg-gray-300"
          >
            바로 구매하기
          </button>
        </div>
      )}
      {addToCartNotice && <p className="text-xs text-amber-600">{addToCartNotice}</p>}
    </div>
  );
}
