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

// 토스 결제창(requestPayment)을 열 때 프론트가 그대로 쓰는 값입니다. 금액과 주문 ID를
// 서버가 정해서 내려주므로, 프론트에서 임의로 바꾼 값으로 결제가 시작되지 않습니다.
export interface TossCheckoutDto {
  orderId: string;
  amount: number;
  orderName: string;
  customerName: string;
  customerEmail: string | null;
  // 숫자만(하이픈 없이) 보냅니다. 토스 SDK 형식입니다.
  customerMobilePhone: string;
  virtualAccountValidHours: number;
  // 복합 과세 상점으로 계약했지만 전 품목 면세일 때만 들어갑니다(TOSS_SEND_TAX_FREE_AMOUNT).
  taxFreeAmount?: number;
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
  checkout?: TossCheckoutDto;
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

export const toPaymentResponseDto = (
  payment: Payment,
  extras: {
    bankAccount?: BankConfig;
    checkout?: TossCheckoutDto;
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
