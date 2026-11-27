// 결제사(PG) 응답을 우리 쪽 공통 형태로 바꾼 결제 객체입니다. 상태 반영·환불·대사 로직은
// 결제사 원본 응답 대신 이 형태만 다루므로, 결제사를 바꿔도 클라이언트(어댑터)만 새로
// 만들면 됩니다. 현재 구현: 나이스페이먼츠(infrastructure/nicepay).

export type PgPaymentStatus =
  // 결제창 인증만 됐거나 아직 결제가 안 된 상태
  | 'READY'
  // 가상계좌가 발급되어 입금을 기다리는 상태
  | 'WAITING_FOR_DEPOSIT'
  // 결제 완료(카드 승인 / 가상계좌 입금 확인)
  | 'DONE'
  | 'CANCELED'
  | 'PARTIAL_CANCELED'
  // 결제 실패(이 시도로는 돈이 움직이지 않음)
  | 'FAILED'
  // 가상계좌 입금기한 만료
  | 'EXPIRED';

export interface PgCancel {
  // 결제사가 발급한 취소 거래 번호입니다. 같은 취소를 두 번 기록하지 않는 기준입니다.
  transactionId: string;
  amount: number;
  reason: string;
  canceledAt: Date | null;
}

export interface PgVirtualAccount {
  bankCode: string;
  accountNumber: string;
  holderName: string | null;
  dueAt: Date | null;
  // 가상계좌 환불 진행 상태(결제사가 알려주는 경우만). 실패면 FAILED/PARTIAL_FAILED.
  refundStatus?: string | null;
}

export interface PgPayment {
  // 결제사 거래 번호(나이스페이 tid)입니다. payments.providerPaymentKey에 저장합니다.
  transactionId: string;
  // 결제 시작 때 우리가 넘긴 주문 ID(payments.providerOrderId)
  orderId: string;
  status: PgPaymentStatus;
  totalAmount: number;
  // 취소하고 남은 금액
  balanceAmount: number;
  approvedAt: Date | null;
  virtualAccount: PgVirtualAccount | null;
  cancels: PgCancel[];
  // 방금 보낸 취소 요청의 취소 거래 번호(취소 응답에만 들어있음)
  lastCancelTransactionId?: string | null;
}

export interface PgRefundAccount {
  bankCode: string;
  accountNumber: string;
  holderName: string;
}

export interface PgCancelRequest {
  reason: string;
  // 생략하면 전액 취소입니다.
  amount?: number;
  // 취소 금액 중 면세 금액
  taxFreeAmount?: number;
  // 가상계좌 입금 후 환불 시 필수
  refundAccount?: PgRefundAccount;
}

// 결제사가 명확하게 거절한 경우입니다. 돈이 움직이지 않았다고 판단할 수 있습니다.
export class PgApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
    this.name = 'PgApiError';
  }
}

// 타임아웃/네트워크 오류처럼 결제사가 처리했는지 알 수 없는 경우입니다. 실패로 단정하면
// 돈은 빠졌는데 주문은 취소되는 불일치가 생기므로, 호출부는 반드시 조회로 다시 확인합니다.
export class PgUnknownResultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PgUnknownResultError';
  }
}
