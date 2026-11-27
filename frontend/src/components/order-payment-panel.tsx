'use client';

import { useState } from 'react';
import { getErrorMessage } from '@/lib/error-message';
import {
  describeRefundResult,
  isCaptured,
  isWaitingForDeposit,
  PAYMENT_METHOD_LABELS,
  type Payment,
  type RefundAccountInput,
  type RefundStatus,
} from '@/lib/payments';
import { requestNicepayPayment, type OnlinePaymentMethod } from '@/lib/nicepay';
import { usePaymentConfig } from '@/lib/payment-config';
import { VirtualAccountInfo } from '@/components/virtual-account-info';
import { DepositInfo } from '@/components/deposit-info';
import {
  EMPTY_REFUND_ACCOUNT,
  isRefundAccountFilled,
  RefundAccountFields,
} from '@/components/refund-account-fields';

export interface PaymentPanelOrder {
  orderNumber: string;
  status: string;
  totalAmount: number;
  shippedAt: string | null;
  paymentDueAt: string | null;
}

// 회원(주문내역)과 비회원(주문조회)이 호출하는 API만 다르고 화면 흐름은 같아서, API 호출만
// 바깥에서 넘겨받습니다.
export interface PaymentPanelActions {
  initiate: (method: OnlinePaymentMethod) => Promise<Payment>;
  cancel: (body: {
    reason: string;
    refundAccount?: RefundAccountInput;
  }) => Promise<{ refundStatus: RefundStatus }>;
  requestRefund: (body: {
    reason: string;
    reasonCategory: string;
    refundAccount?: RefundAccountInput;
  }) => Promise<void>;
  // 취소된 주문에 가상계좌 입금이 들어온 경우, 환불받을 계좌를 보내 바로 환불받습니다.
  submitRefundAccount: (account: RefundAccountInput) => Promise<void>;
}

const CANCELABLE_BY_CUSTOMER = ['PENDING_PAYMENT', 'PAID'];

// 발송 후에는 파손/불량·오배송에 한해서만, 발송일로부터 30일 이내에만 환불을 요청할 수
// 있습니다(백엔드 PaymentService.requestRefund와 동일한 규칙 — 신선식품이라 단순변심은
// 발송 전 주문취소로만 가능하고, 하자/오배송은 전자상거래법상 그 제한의 예외입니다).
const REFUND_REQUEST_REASON_LABELS: Record<string, string> = {
  DAMAGED_OR_DEFECTIVE: '파손/불량 상품을 받았어요',
  WRONG_ITEM_SHIPPED: '주문한 것과 다른 상품이 왔어요',
};
const REFUND_REQUEST_WINDOW_DAYS = 30;

const canRequestRefund = (order: PaymentPanelOrder, payment: Payment | null): boolean => {
  if (order.status !== 'SHIPPED' && order.status !== 'DELIVERED') {
    return false;
  }
  if (!order.shippedAt || !isCaptured(payment) || payment?.refundRequestedAt) {
    return false;
  }
  const deadline = new Date(order.shippedAt).getTime() + REFUND_REQUEST_WINDOW_DAYS * 86_400_000;
  return Date.now() <= deadline;
};

export function OrderPaymentPanel({
  order,
  payment,
  actions,
  onChanged,
}: {
  order: PaymentPanelOrder;
  payment: Payment | null;
  actions: PaymentPanelActions;
  onChanged: () => void;
}): JSX.Element {
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const paymentConfig = usePaymentConfig();

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelAccount, setCancelAccount] = useState<RefundAccountInput>(EMPTY_REFUND_ACCOUNT);
  const [isCanceling, setIsCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [isRefundOpen, setIsRefundOpen] = useState(false);
  const [refundCategory, setRefundCategory] = useState('');
  const [refundText, setRefundText] = useState('');
  const [refundAccount, setRefundAccount] = useState<RefundAccountInput>(EMPTY_REFUND_ACCOUNT);
  const [isRequestingRefund, setIsRequestingRefund] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const [lateDepositAccount, setLateDepositAccount] =
    useState<RefundAccountInput>(EMPTY_REFUND_ACCOUNT);
  const [isSubmittingLateDeposit, setIsSubmittingLateDeposit] = useState(false);

  const waitingForDeposit = isWaitingForDeposit(payment);
  // 주문이 취소된 뒤에 입금이 들어온 경우입니다(돌려받을 계좌가 필요).
  const paidAfterCancel = order.status === 'CANCELED' && isCaptured(payment);

  const handleLateDepositRefund = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmittingLateDeposit) {
      return;
    }
    if (!isRefundAccountFilled(lateDepositAccount)) {
      setError('환불받을 계좌를 정확히 입력해주세요.');
      return;
    }
    setIsSubmittingLateDeposit(true);
    setError(null);
    try {
      await actions.submitRefundAccount(lateDepositAccount);
      setNotice('환불을 접수했어요. 영업일 기준 2일 안에 입금됩니다.');
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err, '환불 요청에 실패했습니다.'));
    } finally {
      setIsSubmittingLateDeposit(false);
    }
  };
  const isVirtualAccountCaptured = isCaptured(payment) && payment?.method === 'VIRTUAL_ACCOUNT';
  const needsPayment =
    order.status === 'PENDING_PAYMENT' && !waitingForDeposit && payment?.method !== 'BANK_TRANSFER';

  const handlePay = async (method: OnlinePaymentMethod): Promise<void> => {
    if (isPaying) {
      return;
    }
    setError(null);
    setNotice(null);
    setIsPaying(true);
    try {
      const started = await actions.initiate(method);
      if (!started.checkout) {
        // 이미 가상계좌가 발급돼 있는 경우 등 결제창을 다시 열 필요가 없는 경우입니다.
        onChanged();
        return;
      }
      // 결제창이 열리고, 결제를 마치면 결과 페이지로 이동합니다.
      await requestNicepayPayment(method, started.checkout, (failure) => setError(failure));
    } catch (err) {
      setError(getErrorMessage(err, '결제를 시작하지 못했습니다.'));
    } finally {
      setIsPaying(false);
    }
  };

  const openCancel = (): void => {
    setCancelReason('');
    setCancelAccount(EMPTY_REFUND_ACCOUNT);
    setCancelError(null);
    setIsCancelOpen(true);
  };

  const handleCancel = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isCanceling) {
      return;
    }
    if (isVirtualAccountCaptured && !isRefundAccountFilled(cancelAccount)) {
      setCancelError('환불받을 계좌를 정확히 입력해주세요.');
      return;
    }
    setIsCanceling(true);
    setCancelError(null);
    try {
      const { refundStatus } = await actions.cancel({
        reason: cancelReason,
        refundAccount: isVirtualAccountCaptured ? cancelAccount : undefined,
      });
      setIsCancelOpen(false);
      setNotice(describeRefundResult(refundStatus));
      onChanged();
    } catch (err) {
      setCancelError(getErrorMessage(err, '주문 취소에 실패했습니다.'));
    } finally {
      setIsCanceling(false);
    }
  };

  const openRefund = (): void => {
    setRefundCategory('');
    setRefundText('');
    setRefundAccount(EMPTY_REFUND_ACCOUNT);
    setRefundError(null);
    setIsRefundOpen(true);
  };

  const handleRefundRequest = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isRequestingRefund) {
      return;
    }
    if (isVirtualAccountCaptured && !isRefundAccountFilled(refundAccount)) {
      setRefundError('환불받을 계좌를 정확히 입력해주세요.');
      return;
    }
    setIsRequestingRefund(true);
    setRefundError(null);
    try {
      await actions.requestRefund({
        reason: refundText,
        reasonCategory: refundCategory,
        refundAccount: isVirtualAccountCaptured ? refundAccount : undefined,
      });
      setIsRefundOpen(false);
      setNotice('환불 요청이 접수되었어요. 담당자가 확인 후 환불해드릴게요.');
      onChanged();
    } catch (err) {
      setRefundError(getErrorMessage(err, '환불 요청에 실패했습니다.'));
    } finally {
      setIsRequestingRefund(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-2">
      {payment && (
        <p className="text-xs text-gray-500">
          결제수단 · {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
          {payment.refundedAmount > 0 && (
            <span className="font-semibold text-gray-700">
              {' '}
              · 환불 {payment.refundedAmount.toLocaleString()}원
              {payment.status === 'PARTIALLY_REFUNDED' && ' (부분 환불)'}
            </span>
          )}
        </p>
      )}

      {waitingForDeposit && payment?.virtualAccount && (
        <VirtualAccountInfo account={payment.virtualAccount} amount={payment.amount} />
      )}

      {order.status === 'PENDING_PAYMENT' && payment?.method === 'BANK_TRANSFER' && (
        <DepositInfo bankAccount={payment.bankAccount} amount={payment.amount} />
      )}

      {needsPayment && (
        <div className="rounded-xl bg-accent-50 p-3 text-xs">
          <p className="font-semibold text-accent-600">아직 결제가 완료되지 않았어요.</p>
          {order.paymentDueAt && (
            <p className="mt-1 text-gray-600">
              {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지 결제하지 않으면 주문이 자동
              취소돼요.
            </p>
          )}
          {paymentConfig?.onlinePaymentEnabled ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handlePay('VIRTUAL_ACCOUNT')}
                disabled={isPaying}
                className="btn btn-sm btn-primary"
              >
                가상계좌로 결제
              </button>
              <button
                type="button"
                onClick={() => handlePay('CARD')}
                disabled={isPaying}
                className="btn btn-sm btn-secondary"
              >
                카드·간편결제
              </button>
            </div>
          ) : (
            <p className="mt-1 text-gray-500">
              온라인 결제 준비 중입니다. 고객센터로 문의해주세요.
            </p>
          )}
        </div>
      )}

      {paidAfterCancel && (
        <form
          onSubmit={handleLateDepositRefund}
          className="flex flex-col gap-2 rounded-xl bg-accent-50 p-3"
        >
          <p className="text-xs font-semibold text-accent-600">
            주문이 취소된 뒤에 입금이 확인됐어요. 돌려받을 계좌를 입력해주시면 바로 환불해드려요.
          </p>
          <RefundAccountFields value={lateDepositAccount} onChange={setLateDepositAccount} />
          <button
            type="submit"
            disabled={isSubmittingLateDeposit}
            className="btn btn-sm btn-primary"
          >
            {isSubmittingLateDeposit ? '접수하는 중...' : '환불받기'}
          </button>
        </form>
      )}

      {payment?.refundRequestedAt && !paidAfterCancel && (
        <p className="text-xs text-gray-500">환불 요청됨 (검토 중)</p>
      )}
      {payment?.refundRequestRejectedAt && !payment.refundRequestedAt && (
        <p className="text-xs text-gray-500">
          환불 요청이 반려되었어요
          {payment.refundRequestRejectNote ? `: ${payment.refundRequestRejectNote}` : '.'}
        </p>
      )}

      {notice && <p className="text-xs font-medium text-brand-700">{notice}</p>}
      {error && <p className="error-text">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {CANCELABLE_BY_CUSTOMER.includes(order.status) && (
          <button type="button" onClick={openCancel} className="btn btn-sm btn-danger">
            주문 취소
          </button>
        )}
        {canRequestRefund(order, payment) && (
          <button type="button" onClick={openRefund} className="btn btn-sm btn-danger">
            환불 요청
          </button>
        )}
      </div>

      {isCancelOpen && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-2 text-lg font-bold">주문 취소</h2>
            <p className="mb-4 text-xs text-gray-500">
              {isCaptured(payment)
                ? payment?.method === 'CARD'
                  ? '결제한 카드로 바로 환불돼요(카드사에 따라 3~7영업일).'
                  : payment?.method === 'VIRTUAL_ACCOUNT'
                    ? '입금하신 금액을 아래 계좌로 바로 돌려드려요.'
                    : '담당자가 확인 후 환불해드려요.'
                : waitingForDeposit
                  ? '발급된 입금 계좌는 더 이상 쓸 수 없게 됩니다.'
                  : '아직 결제 전이라 바로 취소돼요.'}
            </p>
            <form onSubmit={handleCancel} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                취소 사유
                <textarea
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  rows={2}
                  className="field"
                  required
                  minLength={2}
                />
              </label>
              {isVirtualAccountCaptured && (
                <RefundAccountFields value={cancelAccount} onChange={setCancelAccount} />
              )}
              {cancelError && <p className="error-text">{cancelError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCancelOpen(false)}
                  className="btn btn-secondary"
                >
                  닫기
                </button>
                <button type="submit" disabled={isCanceling} className="btn btn-danger">
                  {isCanceling ? '취소하는 중...' : '주문 취소'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isRefundOpen && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-2 text-lg font-bold">환불 요청</h2>
            <p className="mb-4 text-xs text-gray-500">
              발송 후에는 파손/불량 또는 오배송인 경우에만 환불을 요청할 수 있어요. 요청 후 관리자가
              확인하면 환불이 진행됩니다(즉시 환불되지 않아요).
            </p>
            <form onSubmit={handleRefundRequest} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                사유
                <select
                  value={refundCategory}
                  onChange={(event) => setRefundCategory(event.target.value)}
                  className="field"
                  required
                >
                  <option value="" disabled>
                    선택해주세요
                  </option>
                  {Object.entries(REFUND_REQUEST_REASON_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                상세 내용
                <textarea
                  value={refundText}
                  onChange={(event) => setRefundText(event.target.value)}
                  rows={3}
                  placeholder="어떤 부분이 파손/불량이었는지, 또는 어떤 상품이 잘못 왔는지 알려주세요."
                  className="field"
                  required
                  minLength={2}
                />
              </label>
              {isVirtualAccountCaptured && (
                <RefundAccountFields value={refundAccount} onChange={setRefundAccount} />
              )}
              {refundError && <p className="error-text">{refundError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRefundOpen(false)}
                  className="btn btn-secondary"
                >
                  닫기
                </button>
                <button type="submit" disabled={isRequestingRefund} className="btn btn-primary">
                  {isRequestingRefund ? '요청하는 중...' : '환불 요청'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
