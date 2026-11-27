// 신규 주문은 결제사(나이스페이먼츠)를 거치는 CARD(카드·간편결제)와 VIRTUAL_ACCOUNT(가상계좌,
// 입금 자동확인)만 씁니다. BANK_TRANSFER는 관리자가 통장을 보고 수동 확인하던 방식으로, 이미
// 접수된 주문 처리를 위해 남겨둡니다(payment.bankTransferEnabled로만 신규 선택 가능).
export enum PaymentMethod {
  BANK_TRANSFER = 'BANK_TRANSFER',
  CARD = 'CARD',
  VIRTUAL_ACCOUNT = 'VIRTUAL_ACCOUNT',
}

export const PG_PAYMENT_METHODS: PaymentMethod[] = [
  PaymentMethod.CARD,
  PaymentMethod.VIRTUAL_ACCOUNT,
];
