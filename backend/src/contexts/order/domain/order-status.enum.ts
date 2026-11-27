export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  PREPARING = 'PREPARING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELED = 'CANCELED',
  // 발송 후(하자·오배송 등) 전액 환불된 주문입니다. 발송 전 환불은 CANCELED로 끝납니다.
  // 신선식품 특성상 반품 상품은 재판매가 어려워 재고는 자동 복구하지 않습니다(필요하면
  // 관리자가 재고 조정에서 '반품 입고'로 직접 반영).
  REFUNDED = 'REFUNDED',
}

// 관리자 상태 변경 API(PATCH /status)로는 바꿀 수 없는 상태입니다. 결제완료(PAID)는 실제
// 결제 확인(토스 승인/입금 웹훅, 수동 무통장입금 확인)으로만, 취소/환불은 결제 취소와 반드시
// 함께 일어나야 해서 전용 API(주문 취소, 결제 환불)로만 처리합니다. 예전에는 관리자 화면의
// "입금 확인됨으로 변경" 버튼으로 돈이 들어오지 않은 주문도 결제완료로 바꿀 수 있었습니다.
export const STATUSES_REQUIRING_PAYMENT_FLOW: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.CANCELED,
  OrderStatus.REFUNDED,
];
