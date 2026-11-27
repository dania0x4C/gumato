// 백엔드 OrderStatus enum 값을 고객에게 보여줄 한글 라벨로 변환합니다.
// 관리자 화면은 운영자가 상태값을 정확히 구분해야 해서 원문(enum)을 그대로 유지합니다.
const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: '결제 대기중',
  PAID: '결제 완료',
  PREPARING: '상품 준비중',
  SHIPPED: '배송중',
  DELIVERED: '배송 완료',
  CANCELED: '주문 취소',
  REFUNDED: '환불 완료',
};

export const getOrderStatusLabel = (status: string): string =>
  ORDER_STATUS_LABELS[status] ?? status;
