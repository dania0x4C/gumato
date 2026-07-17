'use client';

import { useState } from 'react';
import { useCartStore } from '@/store/cart-store';
import { MAX_CART_QUANTITY } from '@/lib/constants';
import type { Product } from '@/lib/products';

export function AddToCartButton({ product }: { product: Product }): JSX.Element {
  const addItem = useCartStore((state) => state.addItem);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  // 첫 번째 옵션이 품절이어도 다른 옵션은 구매 가능할 수 있으므로,
  // 재고 있는 옵션을 우선 선택합니다. 전부 품절이면 첫 옵션을 기본값으로 둡니다.
  const [selectedOptionId, setSelectedOptionId] = useState(
    product.options.find((option) => option.inStock)?.id ?? product.options[0]?.id ?? '',
  );

  const selectedOption = product.options.find((option) => option.id === selectedOptionId);
  const hasOptions = product.options.length > 0;
  const inStock = hasOptions ? (selectedOption?.inStock ?? false) : product.inStock;
  const lowStock = hasOptions ? (selectedOption?.lowStock ?? false) : product.lowStock;

  const handleClick = (): void => {
    addItem({
      productId: product.id,
      productOptionId: selectedOption?.id,
      name: product.name,
      optionName: selectedOption?.name,
      price: selectedOption ? selectedOption.price : product.price,
      quantity,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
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
        <button
          type="button"
          disabled
          className="rounded bg-gray-300 px-6 py-3 font-medium text-white"
        >
          품절
        </button>
      ) : (
        <div className="flex items-center gap-3">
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
              onClick={() => setQuantity((current) => Math.min(MAX_CART_QUANTITY, current + 1))}
              disabled={quantity >= MAX_CART_QUANTITY}
              className="px-3 py-2 text-lg text-gray-500 disabled:text-gray-300"
              aria-label="수량 증가"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="rounded bg-brand-600 px-6 py-3 font-medium text-white"
          >
            {added ? '담았습니다' : '장바구니 담기'}
          </button>
        </div>
      )}
    </div>
  );
}
