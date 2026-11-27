export enum PaymentStatus {
  // 결제 전입니다. 가상계좌는 계좌 발급 후 입금 대기 중일 때도 이 상태입니다.
  PENDING = 'PENDING',
  // 돈이 들어온 상태입니다(카드 승인 완료 / 가상계좌·무통장 입금 확인).
  CONFIRMED = 'CONFIRMED',
  // 일부 금액만 환불된 상태입니다. 남은 금액은 여전히 매출입니다.
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
  // 돈이 들어오기 전에 주문이 취소되어 결제 자체가 무효가 된 상태입니다.
  CANCELED = 'CANCELED',
}

// 실제로 돈을 받은(환불할 금액이 남아있을 수 있는) 상태입니다.
export const CAPTURED_PAYMENT_STATUSES: PaymentStatus[] = [
  PaymentStatus.CONFIRMED,
  PaymentStatus.PARTIALLY_REFUNDED,
];
