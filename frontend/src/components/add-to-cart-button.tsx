'use client';

import { useState } from 'react';
import { useCartStore } from '@/store/cart-store';
import type { Product } from '@/lib/products';

export function AddToCartButton({ product }: { product: Product }): JSX.Element {
  const addItem = useCartStore((state) => state.addItem);
  const [added, setAdded] = useState(false);

  const handleClick = (): void => {
    addItem({ productId: product.id, name: product.name, price: product.price, quantity: 1 });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!product.inStock}
      className="rounded bg-brand-600 px-6 py-3 font-medium text-white disabled:bg-gray-300"
    >
      {product.inStock ? (added ? '담았습니다' : '장바구니 담기') : '품절'}
    </button>
  );
}
