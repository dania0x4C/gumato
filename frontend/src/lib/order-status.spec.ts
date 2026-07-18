import { getOrderStatusLabel } from './order-status';

describe('getOrderStatusLabel', () => {
  it('알려진 상태값을 한글 라벨로 변환한다', () => {
    expect(getOrderStatusLabel('PENDING_PAYMENT')).toBe('결제 대기중');
    expect(getOrderStatusLabel('DELIVERED')).toBe('배송 완료');
  });

  it('알 수 없는 상태값은 원문 그대로 반환한다', () => {
    expect(getOrderStatusLabel('UNKNOWN_STATUS')).toBe('UNKNOWN_STATUS');
  });
});
