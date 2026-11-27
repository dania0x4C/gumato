import { OrderStatus } from './order-status.enum';
import { isValidOrderStatusTransition } from './order-status-transitions';

describe('isValidOrderStatusTransition', () => {
  it.each([
    [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID],
    [OrderStatus.PENDING_PAYMENT, OrderStatus.CANCELED],
    [OrderStatus.PAID, OrderStatus.PREPARING],
    [OrderStatus.PAID, OrderStatus.CANCELED],
    [OrderStatus.PREPARING, OrderStatus.SHIPPED],
    [OrderStatus.PREPARING, OrderStatus.CANCELED],
    [OrderStatus.SHIPPED, OrderStatus.DELIVERED],
    [OrderStatus.SHIPPED, OrderStatus.REFUNDED],
    [OrderStatus.DELIVERED, OrderStatus.REFUNDED],
  ])('%s -> %s 전이는 허용된다', (from, to) => {
    expect(isValidOrderStatusTransition(from, to)).toBe(true);
  });

  it.each([
    [OrderStatus.PENDING_PAYMENT, OrderStatus.PREPARING],
    [OrderStatus.PENDING_PAYMENT, OrderStatus.SHIPPED],
    [OrderStatus.PENDING_PAYMENT, OrderStatus.DELIVERED],
    [OrderStatus.PAID, OrderStatus.SHIPPED],
    [OrderStatus.PAID, OrderStatus.DELIVERED],
    [OrderStatus.PREPARING, OrderStatus.PAID],
    [OrderStatus.PREPARING, OrderStatus.DELIVERED],
    [OrderStatus.SHIPPED, OrderStatus.PREPARING],
    [OrderStatus.SHIPPED, OrderStatus.CANCELED],
    [OrderStatus.DELIVERED, OrderStatus.CANCELED],
    [OrderStatus.DELIVERED, OrderStatus.PAID],
    [OrderStatus.PAID, OrderStatus.REFUNDED],
    [OrderStatus.PREPARING, OrderStatus.REFUNDED],
  ])('%s -> %s 전이는 거부된다', (from, to) => {
    expect(isValidOrderStatusTransition(from, to)).toBe(false);
  });

  it('배송완료(DELIVERED) 상태에서는 환불(REFUNDED) 외에는 전이할 수 없다', () => {
    Object.values(OrderStatus)
      .filter((status) => status !== OrderStatus.DELIVERED && status !== OrderStatus.REFUNDED)
      .forEach((status) => {
        expect(isValidOrderStatusTransition(OrderStatus.DELIVERED, status)).toBe(false);
      });
  });

  it('취소(CANCELED) 상태에서는 어떤 상태로도 전이할 수 없다 (최종 상태)', () => {
    Object.values(OrderStatus)
      .filter((status) => status !== OrderStatus.CANCELED)
      .forEach((status) => {
        expect(isValidOrderStatusTransition(OrderStatus.CANCELED, status)).toBe(false);
      });
  });

  it('환불(REFUNDED) 상태에서는 어떤 상태로도 전이할 수 없다 (최종 상태)', () => {
    Object.values(OrderStatus)
      .filter((status) => status !== OrderStatus.REFUNDED)
      .forEach((status) => {
        expect(isValidOrderStatusTransition(OrderStatus.REFUNDED, status)).toBe(false);
      });
  });
});
