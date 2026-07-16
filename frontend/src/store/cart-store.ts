import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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
                  ? { ...candidate, quantity: candidate.quantity + item.quantity }
                  : candidate,
              ),
            };
          }
          return { items: [...state.items, item] };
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
              ? { ...candidate, quantity }
              : candidate,
          ),
        })),
      clear: () => set({ items: [] }),
    }),
    { name: 'gumato-cart' },
  ),
);
