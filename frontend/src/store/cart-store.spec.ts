import { useCartStore } from './cart-store';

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

  it('clear는 모든 항목을 비운다', () => {
    useCartStore.getState().addItem({ productId: 'p1', name: '사과', price: 5000, quantity: 1 });

    useCartStore.getState().clear();

    expect(useCartStore.getState().items).toHaveLength(0);
  });
});
