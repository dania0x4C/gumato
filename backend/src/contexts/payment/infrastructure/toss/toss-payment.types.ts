// 토스페이먼츠 Core API(https://docs.tosspayments.com/reference)의 Payment 객체 중
// 우리가 실제로 쓰는 필드만 정의합니다. 응답에는 이보다 훨씬 많은 필드가 있습니다.

export type TossPaymentStatus =
  | 'READY'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_DEPOSIT'
  | 'DONE'
  | 'CANCELED'
  | 'PARTIAL_CANCELED'
  | 'ABORTED'
  | 'EXPIRED';

export interface TossCancel {
  cancelAmount: number;
  cancelReason: string;
  canceledAt: string;
  transactionKey: string;
  cancelStatus?: string;
}

export interface TossVirtualAccount {
  accountNumber: string;
  bankCode: string;
  customerName: string;
  // 타임존 표기가 없는 KST 시각입니다(yyyy-MM-dd'T'HH:mm:ss).
  dueDate: string;
  expired?: boolean;
  // 가상계좌 환불 진행 상태: NONE, PENDING, FAILED, PARTIAL_FAILED, COMPLETED
  refundStatus?: string;
}

export interface TossPayment {
  paymentKey: string;
  orderId: string;
  status: TossPaymentStatus;
  method: string | null;
  totalAmount: number;
  balanceAmount: number;
  approvedAt: string | null;
  // 가상계좌 웹훅 검증용 값입니다. 승인 응답에만 들어있고 이후 조회에서는 null일 수 있습니다.
  secret?: string | null;
  virtualAccount?: TossVirtualAccount | null;
  cancels?: TossCancel[] | null;
}

export interface TossRefundReceiveAccount {
  bank: string;
  accountNumber: string;
  holderName: string;
}

export interface TossCancelRequest {
  cancelReason: string;
  cancelAmount?: number;
  // 면세 상점·복합 과세 상점에서 취소 금액 중 면세 금액입니다.
  taxFreeAmount?: number;
  refundReceiveAccount?: TossRefundReceiveAccount;
}

// 웹훅 본문입니다. PAYMENT_STATUS_CHANGED는 eventType + data(Payment 객체),
// DEPOSIT_CALLBACK은 eventType 없이 secret/status/orderId가 최상위에 옵니다.
export interface TossWebhookBody {
  eventType?: string;
  createdAt?: string;
  data?: Partial<TossPayment>;
  secret?: string;
  status?: string;
  orderId?: string;
  transactionKey?: string;
}
