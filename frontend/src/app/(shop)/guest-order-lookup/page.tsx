'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { getOrderStatusLabel } from '@/lib/order-status';
import { getTrackingUrl } from '@/lib/courier-tracking';

interface GuestOrder {
  orderNumber: string;
  status: string;
  totalAmount: number;
  recipientName: string;
  shippingAddress: string;
  deliveryMessage: string | null;
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
  paymentDueAt: string | null;
  shippedAt: string | null;
}

// 발송 후에는 파손/불량·오배송에 한해서만, 발송일로부터 30일 이내에만 환불을 요청할 수
// 있습니다(백엔드 PaymentService.requestRefund와 동일한 규칙).
const REFUND_REQUEST_REASON_LABELS: Record<string, string> = {
  DAMAGED_OR_DEFECTIVE: '파손/불량 상품을 받았어요',
  WRONG_ITEM_SHIPPED: '주문한 것과 다른 상품이 왔어요',
};
const REFUND_REQUEST_WINDOW_DAYS = 30;

const canRequestRefund = (order: GuestOrder): boolean => {
  if (order.status !== 'SHIPPED' && order.status !== 'DELIVERED') {
    return false;
  }
  if (!order.shippedAt) {
    return false;
  }
  const deadline = new Date(order.shippedAt).getTime() + REFUND_REQUEST_WINDOW_DAYS * 86_400_000;
  return Date.now() <= deadline;
};

export default function GuestOrderLookupPage(): JSX.Element {
  const [orderNumber, setOrderNumber] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [refundReasonCategory, setRefundReasonCategory] = useState('');
  const [refundReasonText, setRefundReasonText] = useState('');
  const [refundRequestError, setRefundRequestError] = useState<string | null>(null);
  const [isSubmittingRefundRequest, setIsSubmittingRefundRequest] = useState(false);
  const [refundRequested, setRefundRequested] = useState(false);

  const handleSearch = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSearching) {
      return;
    }
    setError(null);
    setOrder(null);
    setRefundRequested(false);
    setIsSearching(true);
    try {
      const { data } = await apiClient.post<GuestOrder>('/api/orders/guest/lookup', {
        orderNumber,
        recipientPhone,
      });
      setOrder(data);
    } catch (err) {
      setError(getErrorMessage(err, '주문 조회에 실패했습니다.'));
    } finally {
      setIsSearching(false);
    }
  };

  const openRefundModal = (): void => {
    setRefundReasonCategory('');
    setRefundReasonText('');
    setRefundRequestError(null);
    setIsRefundModalOpen(true);
  };

  const handleSubmitRefundRequest = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmittingRefundRequest) {
      return;
    }
    setIsSubmittingRefundRequest(true);
    setRefundRequestError(null);
    try {
      await apiClient.patch('/api/payments/guest/request-refund', {
        orderNumber,
        recipientPhone,
        reason: refundReasonText,
        reasonCategory: refundReasonCategory,
      });
      setRefundRequested(true);
      setIsRefundModalOpen(false);
    } catch (err) {
      setRefundRequestError(getErrorMessage(err, '환불 요청에 실패했습니다.'));
      setIsSubmittingRefundRequest(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="page-title mb-2">비회원 주문조회</h1>
      <p className="mb-6 text-sm text-gray-500">
        주문 완료 시 안내된 주문번호와 배송지 연락처를 입력해주세요.
      </p>

      <form onSubmit={handleSearch} className="flex flex-col gap-2">
        <input
          placeholder="주문번호 (예: G20260716-ABC123)"
          value={orderNumber}
          onChange={(event) => setOrderNumber(event.target.value)}
          className="field"
          required
        />
        <input
          type="tel"
          inputMode="tel"
          placeholder="연락처 (예: 010-1234-5678)"
          value={recipientPhone}
          onChange={(event) => setRecipientPhone(event.target.value)}
          autoComplete="tel"
          className="field"
          required
        />
        <button
          type="submit"
          disabled={isSearching}
          className="btn btn-primary"
        >
          {isSearching ? '조회 중...' : '주문 조회'}
        </button>
        {error && <p className="error-text">{error}</p>}
      </form>

      {order && (
        <div className="card mt-6 text-sm">
          <div className="flex items-center justify-between">
            <span className="badge badge-soft">{getOrderStatusLabel(order.status)}</span>
            <span className="price tabular text-lg">{order.totalAmount.toLocaleString()}원</span>
          </div>
          <p className="tabular mt-3 font-bold">{order.orderNumber}</p>
          <p className="mt-2 text-gray-600">받는 분 · {order.recipientName}</p>
          <p className="text-gray-600">배송지 · {order.shippingAddress}</p>
          {order.deliveryMessage && (
            <p className="text-gray-600">배송 메시지 · {order.deliveryMessage}</p>
          )}
          {order.status === 'CANCELED' && order.cancelReason && (
            <p className="mt-1 text-xs text-gray-400">취소 사유: {order.cancelReason}</p>
          )}
          {order.trackingNumber && (
            <p className="mt-1 text-xs text-gray-400">
              배송: {order.courier} {order.trackingNumber}
              {order.courier &&
                (() => {
                  const trackingUrl = getTrackingUrl(order.courier, order.trackingNumber);
                  return trackingUrl ? (
                    <>
                      {' · '}
                      <a
                        href={trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link"
                      >
                        배송조회
                      </a>
                    </>
                  ) : null;
                })()}
            </p>
          )}
          {order.status === 'PENDING_PAYMENT' && order.paymentDueAt && (
            <p className="mt-1 text-xs font-semibold text-accent-600">
              입금 기한: {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지
            </p>
          )}
          {refundRequested ? (
            <p className="mt-2 text-xs text-gray-400">환불 요청됨 (검토 중)</p>
          ) : (
            canRequestRefund(order) && (
              <button
                type="button"
                onClick={openRefundModal}
                className="btn btn-sm btn-danger mt-3"
              >
                환불 요청
              </button>
            )
          )}
        </div>
      )}

      {order && (
        <div className="mt-4 rounded-xl bg-brand-50 p-4 text-[13px]">
          <p className="mb-1 font-medium text-brand-700">매번 이렇게 찾아보기 번거로우셨나요?</p>
          <p className="mb-2 text-gray-600">
            회원가입 후 주문 내역 페이지에서 &lsquo;비회원 주문 연결하기&rsquo;를 이용하면, 이
            주문을 포함한 이력을 계정에서 한눈에 볼 수 있어요.
          </p>
          <Link href="/login?mode=register" className="link">
            회원가입하기
          </Link>
        </div>
      )}

      {isRefundModalOpen && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-2 text-lg font-bold">환불 요청</h2>
            <p className="mb-4 text-xs text-gray-500">
              발송 후에는 파손/불량 또는 오배송인 경우에만 환불을 요청할 수 있어요. 요청 후
              관리자가 확인하면 환불이 진행됩니다(즉시 환불되지 않아요).
            </p>
            <form onSubmit={handleSubmitRefundRequest} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                사유
                <select
                  value={refundReasonCategory}
                  onChange={(event) => setRefundReasonCategory(event.target.value)}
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
                  value={refundReasonText}
                  onChange={(event) => setRefundReasonText(event.target.value)}
                  rows={3}
                  placeholder="어떤 부분이 파손/불량이었는지, 또는 어떤 상품이 잘못 왔는지 알려주세요."
                  className="field"
                  required
                  minLength={2}
                />
              </label>
              {refundRequestError && <p className="error-text">{refundRequestError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRefundModalOpen(false)}
                  className="btn btn-secondary"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRefundRequest}
                  className="btn btn-primary"
                >
                  {isSubmittingRefundRequest ? '요청하는 중...' : '환불 요청'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
