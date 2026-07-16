// 고객이 CS 문의나 비회원 주문조회 때 사용할 수 있는, 사람이 읽기 쉬운 주문번호입니다.
// 예: G20260716-A1B2C3 (실제 고유성은 DB의 unique 제약이 보장합니다)
export function generateOrderNumber(now: Date = new Date()): string {
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `G${datePart}-${randomPart}`;
}
