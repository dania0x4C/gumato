// 주문 취소와 결제 환불이 자유 텍스트 사유만 가지고 있어, 건수가 늘어나도 "재고부족
// 때문에 취소가 많다"처럼 근본 원인을 데이터로 집계할 방법이 없었습니다. 자유 텍스트
// reason은 그대로 두고(구체적인 메모 용도), 분류값을 별도로 추가해 나중에 집계할 수
// 있게 합니다. 주문 취소/결제 환불에서 공통으로 씁니다.
export enum CancellationReasonCategory {
  CUSTOMER_CHANGE_OF_MIND = 'CUSTOMER_CHANGE_OF_MIND',
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  WRONG_ITEM_SHIPPED = 'WRONG_ITEM_SHIPPED',
  DAMAGED_OR_DEFECTIVE = 'DAMAGED_OR_DEFECTIVE',
  DELIVERY_DELAY = 'DELIVERY_DELAY',
  // 입금기한 초과로 시스템이 자동으로 취소하는 경우입니다(사람이 고르는 값이 아님).
  PAYMENT_TIMEOUT = 'PAYMENT_TIMEOUT',
  OTHER = 'OTHER',
}
