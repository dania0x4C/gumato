import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { BankConfig } from '../../../core/config/bank.config';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export interface PaymentResponseDto {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  depositorName: string;
  confirmedAt: Date | null;
  refundedAt: Date | null;
  refundReason: string | null;
  refundReasonCategory: CancellationReasonCategory | null;
  refundAccount: string | null;
  refundRequestedAt: Date | null;
  refundRequestReason: string | null;
  refundRequestReasonCategory: CancellationReasonCategory | null;
  createdAt: Date;
  bankAccount?: BankConfig;
}

export const toPaymentResponseDto = (
  payment: Payment,
  bankAccount?: BankConfig,
): PaymentResponseDto => ({
  id: payment.id,
  orderId: payment.order.id,
  method: payment.method,
  status: payment.status,
  amount: Number(payment.amount),
  depositorName: payment.depositorName,
  confirmedAt: payment.confirmedAt,
  refundedAt: payment.refundedAt,
  refundReason: payment.refundReason,
  refundReasonCategory: payment.refundReasonCategory,
  refundAccount: payment.refundAccount,
  refundRequestedAt: payment.refundRequestedAt,
  refundRequestReason: payment.refundRequestReason,
  refundRequestReasonCategory: payment.refundRequestReasonCategory,
  createdAt: payment.createdAt,
  bankAccount: payment.method === PaymentMethod.BANK_TRANSFER ? bankAccount : undefined,
});
