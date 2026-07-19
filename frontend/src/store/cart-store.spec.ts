import { useCartStore } from './cart-store';
import { MAX_CART_QUANTITY } from '@/lib/constants';

describe('cart-store', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [] });
    window.localStorage.clear();
  });

  it('새 상품을 담으면 항목이 추가된다', () => {
    useCartStore.getState().addItem({
      productId: 'p1',
      name: '사과',
      price: 5000,
      quantity: 1,
    });

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0]).toMatchObject({ productId: 'p1', quantity: 1 });
  });

  it('같은 상품(옵션까지 동일)을 다시 담으면 수량이 합쳐진다', () => {
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 1 });
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 2 });

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0].quantity).toBe(3);
  });

  it('같은 상품이라도 옵션이 다르면 별도 항목으로 구분한다', () => {
    useCartStore
      .getState()
      .addItem({ productId: 'p1', productOptionId: 'opt-1kg', name: '사과', price: 5000, quantity: 1 });
    useCartStore
      .getState()
      .addItem({ productId: 'p1', productOptionId: 'opt-3kg', name: '사과', price: 12000, quantity: 1 });

    expect(useCartStore.getState().items).toHaveLength(2);
  });

  it('removeItem은 productId+productOptionId가 일치하는 항목만 제거한다', () => {
    useCartStore
      .getState()
      .addItem({ productId: 'p1', productOptionId: 'opt-1kg', name: '사과', price: 5000, quantity: 1 });
    useCartStore
      .getState()
      .addItem({ productId: 'p1', productOptionId: 'opt-3kg', name: '사과', price: 12000, quantity: 1 });

    useCartStore.getState().removeItem('p1', 'opt-1kg');

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0].productOptionId).toBe('opt-3kg');
  });

  it('updateQuantity는 해당 항목의 수량만 바꾼다', () => {
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 1 });

    useCartStore.getState().updateQuantity('p1', 5);

    expect(useCartStore.getState().items[0].quantity).toBe(5);
  });

  it('같은 상품을 반복해서 담아도 수량이 상한(MAX_CART_QUANTITY)을 넘지 않는다', () => {
    useCartStore
      .getState()
      .addItem({ productId: 'p1', name: '사과', price: 5000, quantity: MAX_CART_QUANTITY - 1 });
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 5 });

    expect(useCartStore.getState().items[0].quantity).toBe(MAX_CART_QUANTITY);
  });

  it('한 번에 담는 수량 자체가 상한을 넘으면 상한으로 클램프된다', () => {
    useCartStore
      .getState()
      .addItem({ productId: 'p1', name: '사과', price: 5000, quantity: MAX_CART_QUANTITY + 50 });

    expect(useCartStore.getState().items[0].quantity).toBe(MAX_CART_QUANTITY);
  });

  it('updateQuantity로 상한을 넘는 값을 넣어도 상한으로 클램프된다', () => {
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 1 });

    useCartStore.getState().updateQuantity('p1', MAX_CART_QUANTITY + 10);

    expect(useCartStore.getState().items[0].quantity).toBe(MAX_CART_QUANTITY);
  });

  it('clear는 모든 항목을 비운다', () => {
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 1 });

    useCartStore.getState().clear();

    expect(useCartStore.getState().items).toHaveLength(0);
  });
});
