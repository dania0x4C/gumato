import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MAX_CART_QUANTITY } from '@/lib/constants';

export interface CartItem {
  productId: string;
  productOptionId?: string;
  name: string;
  optionName?: string;
  price: number;
  quantity: number;
}

// 같은 상품이라도 옵션이 다르면 별도의 장바구니 항목으로 구분합니다.
const cartKey = (item: Pick<CartItem, 'productId' | 'productOptionId'>): string =>
  `${item.productId}:${item.productOptionId ?? ''}`;

export interface CartState {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, productOptionId?: string) => void;
  updateQuantity: (productId: string, quantity: number, productOptionId?: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item) =>
        set((state) => {
          const existing = state.items.find(
            (candidate) => cartKey(candidate) === cartKey(item),
          );
          if (existing) {
            return {
              items: state.items.map((candidate) =>
                cartKey(candidate) === cartKey(item)
                  ? {
                      ...candidate,
                      // "장바구니 담기"를 여러 번 누르면 상한 없이 계속 쌓이던 문제로,
                      // 상품 상세 화면의 상한(MAX_CART_QUANTITY)과 동일하게 클램프합니다.
                      // 실제 재고 검증은 결제 시점에 서버에서 다시 이뤄집니다.
                      quantity: Math.min(candidate.quantity + item.quantity, MAX_CART_QUANTITY),
                    }
                  : candidate,
              ),
            };
          }
          return {
            items: [...state.items, { ...item, quantity: Math.min(item.quantity, MAX_CART_QUANTITY) }],
          };
        }),
      removeItem: (productId, productOptionId) =>
        set((state) => ({
          items: state.items.filter(
            (candidate) => cartKey(candidate) !== cartKey({ productId, productOptionId }),
          ),
        })),
      updateQuantity: (productId, quantity, productOptionId) =>
        set((state) => ({
          items: state.items.map((candidate) =>
            cartKey(candidate) === cartKey({ productId, productOptionId })
              ? { ...candidate, quantity: Math.min(quantity, MAX_CART_QUANTITY) }
              : candidate,
          ),
        })),
      clear: () => set({ items: [] }),
    }),
    { name: 'gumato-cart' },
  ),
);
