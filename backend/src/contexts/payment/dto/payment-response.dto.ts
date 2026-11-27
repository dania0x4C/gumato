import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { PaymentCancellationStatus } from '../domain/payment-cancellation.entity';
import { bankName } from '../domain/bank-codes';
import { BankConfig } from '../../../core/config/bank.config';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export interface VirtualAccountResponseDto {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  holderName: string | null;
  dueAt: Date | null;
}

export interface PaymentCancellationResponseDto {
  id: string;
  amount: number;
  reason: string;
  reasonCategory: CancellationReasonCategory | null;
  status: PaymentCancellationStatus;
  failureMessage: string | null;
  refundAccountMasked: string | null;
  actorEmail: string | null;
  completedAt: Date | null;
  createdAt: Date;
}

// 나이스페이 결제창(AUTHNICE.requestPay)을 열 때 프론트가 그대로 쓰는 값입니다. 금액과 주문
// ID를 서버가 정해서 내려주므로, 프론트에서 임의로 바꾼 값으로 결제가 시작되지 않습니다.
// (바꿔도 승인 단계에서 서명·금액 대조로 막힙니다.)
export interface PgCheckoutDto {
  // 공개해도 되는 클라이언트 키입니다(시크릿 키는 서버에만 있음).
  clientId: string;
  orderId: string;
  amount: number;
  goodsName: string;
  buyerName: string;
  buyerEmail: string | null;
  // 숫자만(하이픈 없이)
  buyerTel: string;
  // 가상계좌 예금주로 표시될 이름(상호명)
  vbankHolder: string;
  vbankValidHours: number;
  // 면세 금액(NICEPAY_SEND_TAX_FREE_AMOUNT=true일 때만)
  taxFreeAmt?: number;
  // 결제창 인증 결과를 받을 백엔드 경로입니다. 프론트가 API 주소를 앞에 붙여 returnUrl로 씁니다.
  returnPath: string;
  // 샌드박스(실제 돈이 오가지 않음) 여부
  testMode: boolean;
}

export interface PaymentResponseDto {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  refundedAmount: number;
  refundableAmount: number;
  depositorName: string;
  confirmedAt: Date | null;
  refundedAt: Date | null;
  refundReason: string | null;
  refundReasonCategory: CancellationReasonCategory | null;
  refundAccount: string | null;
  refundRequestedAt: Date | null;
  refundRequestReason: string | null;
  refundRequestReasonCategory: CancellationReasonCategory | null;
  // 고객이 환불 요청 때 입력한 계좌가 있는지만 알려줍니다(계좌번호는 마스킹).
  refundRequestAccountMasked: string | null;
  refundRequestRejectedAt: Date | null;
  refundRequestRejectNote: string | null;
  virtualAccount: VirtualAccountResponseDto | null;
  providerStatus: string | null;
  providerRefundStatus: string | null;
  createdAt: Date;
  bankAccount?: BankConfig;
  checkout?: PgCheckoutDto;
  cancellations?: PaymentCancellationResponseDto[];
}

export const maskAccountNumber = (accountNumber: string): string =>
  accountNumber.length <= 4
    ? '****'
    : `${'*'.repeat(Math.max(accountNumber.length - 4, 4))}${accountNumber.slice(-4)}`;

export const describeRefundAccount = (
  bankCode: string,
  accountNumber: string,
  holderName: string,
): string => `${bankName(bankCode)} ${maskAccountNumber(accountNumber)} (${holderName})`;

// 결제 결과 페이지(로그인 없이 결제사 주문 ID만으로 조회)에 내려주는 값입니다. 주소가 브라우저
// 기록 등으로 남을 수 있어 화면에 필요한 값만 담고, 이름·내부 ID·환불 정보는 빼둡니다.
export interface PaymentResultDto {
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  virtualAccount: PaymentResponseDto['virtualAccount'];
}

export const toPaymentResultDto = (payment: Payment): PaymentResultDto => {
  const full = toPaymentResponseDto(payment);
  return {
    method: full.method,
    status: full.status,
    amount: full.amount,
    virtualAccount: full.virtualAccount,
  };
};

export const toPaymentResponseDto = (
  payment: Payment,
  extras: {
    bankAccount?: BankConfig;
    checkout?: PgCheckoutDto;
    includeCancellations?: boolean;
  } = {},
): PaymentResponseDto => ({
  id: payment.id,
  orderId: payment.order.id,
  method: payment.method,
  status: payment.status,
  amount: Number(payment.amount),
  refundedAmount: Number(payment.refundedAmount ?? 0),
  refundableAmount: Math.max(Number(payment.amount) - Number(payment.refundedAmount ?? 0), 0),
  depositorName: payment.depositorName,
  confirmedAt: payment.confirmedAt,
  refundedAt: payment.refundedAt,
  refundReason: payment.refundReason,
  refundReasonCategory: payment.refundReasonCategory,
  refundAccount: payment.refundAccount,
  refundRequestedAt: payment.refundRequestedAt,
  refundRequestReason: payment.refundRequestReason,
  refundRequestReasonCategory: payment.refundRequestReasonCategory,
  refundRequestAccountMasked:
    payment.refundRequestBankCode && payment.refundRequestAccountNumber
      ? describeRefundAccount(
          payment.refundRequestBankCode,
          payment.refundRequestAccountNumber,
          payment.refundRequestAccountHolder ?? '',
        )
      : null,
  refundRequestRejectedAt: payment.refundRequestRejectedAt ?? null,
  refundRequestRejectNote: payment.refundRequestRejectNote ?? null,
  virtualAccount:
    payment.virtualAccountNumber && payment.virtualAccountBankCode
      ? {
          bankCode: payment.virtualAccountBankCode,
          bankName: bankName(payment.virtualAccountBankCode),
          accountNumber: payment.virtualAccountNumber,
          holderName: payment.virtualAccountHolder,
          dueAt: payment.virtualAccountDueAt,
        }
      : null,
  providerStatus: payment.providerStatus ?? null,
  providerRefundStatus: payment.providerRefundStatus ?? null,
  createdAt: payment.createdAt,
  bankAccount: payment.method === PaymentMethod.BANK_TRANSFER ? extras.bankAccount : undefined,
  checkout: extras.checkout,
  cancellations: extras.includeCancellations
    ? (payment.cancellations ?? [])
        .slice()
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((cancellation) => ({
          id: cancellation.id,
          amount: Number(cancellation.amount),
          reason: cancellation.reason,
          reasonCategory: cancellation.reasonCategory,
          status: cancellation.status,
          failureMessage: cancellation.failureMessage,
          refundAccountMasked: cancellation.refundAccountMasked,
          actorEmail: cancellation.actorEmail,
          completedAt: cancellation.completedAt,
          createdAt: cancellation.createdAt,
        }))
    : undefined,
});
