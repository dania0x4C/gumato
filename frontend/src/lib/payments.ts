import type { BankAccount } from '@/lib/bank-account';
import type { TossCheckout } from '@/lib/toss-payments';

export type PaymentMethod = 'CARD' | 'VIRTUAL_ACCOUNT' | 'BANK_TRANSFER';
export type PaymentStatus =
  'PENDING' | 'CONFIRMED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'CANCELED';

export interface VirtualAccount {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  holderName: string | null;
  dueAt: string | null;
}

export interface PaymentCancellation {
  id: string;
  amount: number;
  reason: string;
  status: 'REQUESTED' | 'DONE' | 'FAILED';
  failureMessage: string | null;
  refundAccountMasked: string | null;
  actorEmail: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  refundedAmount: number;
  refundableAmount: number;
  depositorName: string;
  confirmedAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  refundReasonCategory: string | null;
  refundAccount: string | null;
  refundRequestedAt: string | null;
  refundRequestReason: string | null;
  refundRequestReasonCategory: string | null;
  refundRequestAccountMasked: string | null;
  refundRequestRejectedAt: string | null;
  refundRequestRejectNote: string | null;
  virtualAccount: VirtualAccount | null;
  providerStatus: string | null;
  // 가상계좌 환불의 실제 입금 진행 상태(FAILED면 고객 계좌로 입금 실패)
  providerRefundStatus: string | null;
  createdAt: string;
  bankAccount?: BankAccount;
  checkout?: TossCheckout;
  cancellations?: PaymentCancellation[];
}

export interface RefundAccountInput {
  bankCode: string;
  accountNumber: string;
  holderName: string;
}

// 주문 취소/환불 API가 함께 돌려주는 환불 처리 결과입니다.
export type RefundStatus = 'NONE' | 'DONE' | 'PENDING' | 'MANUAL';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CARD: '카드·간편결제',
  VIRTUAL_ACCOUNT: '가상계좌',
  BANK_TRANSFER: '무통장입금',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: '결제 대기',
  CONFIRMED: '결제 완료',
  PARTIALLY_REFUNDED: '부분 환불',
  REFUNDED: '환불 완료',
  CANCELED: '결제 취소',
};

export const describeRefundResult = (status: RefundStatus): string => {
  switch (status) {
    case 'DONE':
      return '주문이 취소되고 환불이 완료되었어요. 카드는 카드사 사정에 따라 3~7영업일, 계좌 환불은 영업일 기준 2일 안에 입금돼요.';
    case 'PENDING':
      return '주문이 취소되었어요. 환불 처리 결과를 확인하고 있으니 잠시 후 다시 확인해주세요.';
    case 'MANUAL':
      return '주문이 취소되었어요. 무통장입금 주문은 담당자가 확인 후 직접 환불해드려요.';
    default:
      return '주문이 취소되었어요.';
  }
};

// 가상계좌가 발급됐지만 아직 입금 전인 결제입니다(같은 계좌로 입금해야 함).
export const isWaitingForDeposit = (payment: Payment | null | undefined): boolean =>
  Boolean(
    payment &&
    payment.status === 'PENDING' &&
    payment.method === 'VIRTUAL_ACCOUNT' &&
    payment.virtualAccount,
  );

// 돈이 실제로 들어온(환불할 금액이 남은) 결제입니다.
export const isCaptured = (payment: Payment | null | undefined): boolean =>
  Boolean(payment && (payment.status === 'CONFIRMED' || payment.status === 'PARTIALLY_REFUNDED'));
