'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { getOrderStatusLabel } from '@/lib/order-status';
import { getTrackingUrl } from '@/lib/courier-tracking';

interface OrderItemSummary {
  productId: string;
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
}

interface OrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  itemsAmount: number;
  shippingFee: number;
  totalAmount: number;
  items: OrderItemSummary[];
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
  paymentDueAt: string | null;
  shippedAt: string | null;
  createdAt: string;
}

const CANCELABLE_BY_CUSTOMER = ['PENDING_PAYMENT', 'PAID'];
const STATUS_FILTER_OPTIONS = [
  'ALL',
  'PENDING_PAYMENT',
  'PAID',
  'PREPARING',
  'SHIPPED',
  'DELIVERED',
  'CANCELED',
];

// 발송 후에는 파손/불량·오배송에 한해서만, 발송일로부터 30일 이내에만 환불을 요청할 수
// 있습니다(백엔드 PaymentService.requestRefund와 동일한 규칙 — 신선식품이라 단순변심은
// 발송 전 주문취소로만 가능하고, 하자/오배송은 전자상거래법상 그 제한의 예외입니다).
const REFUND_REQUEST_REASON_LABELS: Record<string, string> = {
  DAMAGED_OR_DEFECTIVE: '파손/불량 상품을 받았어요',
  WRONG_ITEM_SHIPPED: '주문한 것과 다른 상품이 왔어요',
};
const REFUND_REQUEST_WINDOW_DAYS = 30;

const canRequestRefund = (order: OrderSummary): boolean => {
  if (order.status !== 'SHIPPED' && order.status !== 'DELIVERED') {
    return false;
  }
  if (!order.shippedAt) {
    return false;
  }
  const deadline = new Date(order.shippedAt).getTime() + REFUND_REQUEST_WINDOW_DAYS * 86_400_000;
  return Date.now() <= deadline;
};

export default function OrderHistoryPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [claimOrderNumber, setClaimOrderNumber] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);

  const [refundRequestOrderId, setRefundRequestOrderId] = useState<string | null>(null);
  const [refundReasonCategory, setRefundReasonCategory] = useState('');
  const [refundReasonText, setRefundReasonText] = useState('');
  const [refundRequestError, setRefundRequestError] = useState<string | null>(null);
  const [isSubmittingRefundRequest, setIsSubmittingRefundRequest] = useState(false);
  // 요청 직후 화면에서 바로 "요청됨"으로 보이게 하기 위한 세션 로컬 상태입니다. 서버의
  // 진짜 상태는 결제(Payment)에 있지만 이 페이지는 주문만 조회하므로, 새로고침하면
  // 다시 버튼이 보일 수 있습니다 — 그때 다시 요청하면 서버가 중복 요청을 막아줍니다.
  const [requestedRefundOrderIds, setRequestedRefundOrderIds] = useState<Set<string>>(new Set());

  const loadOrders = (): void => {
    if (!user) {
      return;
    }
    apiClient
      .get<OrderSummary[]>('/api/orders')
      .then((response) => setOrders(response.data))
      .catch(() => setOrders([]));
  };

  useEffect(loadOrders, [user]);

  const openClaimModal = (): void => {
    setClaimOrderNumber('');
    setClaimPhone('');
    setClaimError(null);
    setIsClaimModalOpen(true);
  };

  // 비회원으로 주문한 뒤 나중에 회원가입/로그인한 경우, 그 주문을 여기서 본인 계정의
  // 주문내역으로 가져올 수 있습니다. 연락처가 같다고 자동으로 연결하지 않고, 비회원
  // 주문조회와 동일하게 주문번호+연락처를 직접 입력받아 본인 확인을 거칩니다.
  const handleClaimSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isClaiming) {
      return;
    }
    setClaimError(null);
    setIsClaiming(true);
    try {
      await apiClient.post('/api/orders/claim', {
        orderNumber: claimOrderNumber,
        recipientPhone: claimPhone,
      });
      setIsClaimModalOpen(false);
      loadOrders();
    } catch (err) {
      setClaimError(getErrorMessage(err, '주문 연결에 실패했습니다.'));
    } finally {
      setIsClaiming(false);
    }
  };

  const handleCancelOrder = async (orderId: string): Promise<void> => {
    const reason = window.prompt('취소 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/orders/${orderId}/cancel`, { reason });
      loadOrders();
    } catch (err) {
      setError(getErrorMessage(err, '주문 취소에 실패했습니다.'));
    }
  };

  const openRefundRequestModal = (orderId: string): void => {
    setRefundRequestOrderId(orderId);
    setRefundReasonCategory('');
    setRefundReasonText('');
    setRefundRequestError(null);
  };

  const closeRefundRequestModal = (): void => {
    setRefundRequestOrderId(null);
    setIsSubmittingRefundRequest(false);
  };

  const handleSubmitRefundRequest = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!refundRequestOrderId || isSubmittingRefundRequest) {
      return;
    }
    setIsSubmittingRefundRequest(true);
    setRefundRequestError(null);
    try {
      await apiClient.patch(`/api/payments/${refundRequestOrderId}/request-refund`, {
        reason: refundReasonText,
        reasonCategory: refundReasonCategory,
      });
      setRequestedRefundOrderIds((current) => new Set(current).add(refundRequestOrderId));
      closeRefundRequestModal();
    } catch (err) {
      setRefundRequestError(getErrorMessage(err, '환불 요청에 실패했습니다.'));
      setIsSubmittingRefundRequest(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.status !== statusFilter) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      const matchesOrderNumber = order.orderNumber.toLowerCase().includes(keyword);
      const matchesProduct = order.items.some((item) =>
        item.productName.toLowerCase().includes(keyword),
      );
      return matchesOrderNumber || matchesProduct;
    });
  }, [orders, search, statusFilter]);

  if (!user) {
    return (
      <div>
        <p className="mb-4 text-gray-600">로그인 후 이용할 수 있는 페이지입니다.</p>
        <div className="flex gap-3">
          <Link href="/login" className="text-brand-700 underline">
            로그인 하러 가기
          </Link>
          <Link href="/login?mode=register" className="text-gray-500 underline">
            회원가입 하러 가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">주문 내역</h1>
        <div className="flex items-center gap-3">
          <button type="button" onClick={openClaimModal} className="text-sm text-brand-700 underline">
            비회원 주문 연결하기
          </button>
          <Link href="/my-page" className="text-sm text-brand-700 underline">
            마이페이지로 돌아가기
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <input
          type="search"
          placeholder="주문번호 또는 상품명으로 검색"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded border border-gray-300 px-3 py-2 text-sm"
        >
          {STATUS_FILTER_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {status === 'ALL' ? '전체 상태' : getOrderStatusLabel(status)}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <ul className="flex flex-col gap-3">
        {filteredOrders.map((order) => (
          <li key={order.id} className="rounded border border-gray-200 px-4 py-3 text-sm">
            <div className="mb-1 flex items-center justify-between">
              <p className="font-mono text-xs text-gray-400">{order.orderNumber}</p>
              <p className="font-medium">{getOrderStatusLabel(order.status)}</p>
            </div>
            <p className="text-xs text-gray-400">
              주문일시: {new Date(order.createdAt).toLocaleString('ko-KR')}
            </p>
            <ul className="mt-2 flex flex-col gap-0.5 text-xs text-gray-500">
              {order.items.map((item) => (
                <li key={`${item.productId}:${item.optionName ?? ''}`}>
                  {item.productName}
                  {item.optionName && ` (${item.optionName})`} x {item.quantity} -{' '}
                  {(item.unitPrice * item.quantity).toLocaleString()}원
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-gray-400">
              상품 금액 {order.itemsAmount.toLocaleString()}원 + 배송비{' '}
              {order.shippingFee === 0 ? '무료' : `${order.shippingFee.toLocaleString()}원`}
            </p>
            <p className="font-medium text-gray-700">합계 {order.totalAmount.toLocaleString()}원</p>
            {order.status === 'CANCELED' && order.cancelReason && (
              <p className="text-xs text-gray-400">취소 사유: {order.cancelReason}</p>
            )}
            {order.trackingNumber && (
              <p className="text-xs text-gray-400">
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
                          className="text-brand-700 underline"
                        >
                          배송조회
                        </a>
                      </>
                    ) : null;
                  })()}
              </p>
            )}
            {order.status === 'PENDING_PAYMENT' && order.paymentDueAt && (
              <p className="text-xs text-amber-600">
                입금 기한: {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지 (기한이
                지나면 자동 취소됩니다)
              </p>
            )}
            {CANCELABLE_BY_CUSTOMER.includes(order.status) && (
              <button
                type="button"
                onClick={() => handleCancelOrder(order.id)}
                className="mt-2 text-xs text-red-500"
              >
                주문 취소
              </button>
            )}
            {requestedRefundOrderIds.has(order.id) ? (
              <p className="mt-2 text-xs text-gray-400">환불 요청됨 (검토 중)</p>
            ) : (
              canRequestRefund(order) && (
                <button
                  type="button"
                  onClick={() => openRefundRequestModal(order.id)}
                  className="mt-2 text-xs text-red-500"
                >
                  환불 요청
                </button>
              )
            )}
          </li>
        ))}
        {filteredOrders.length === 0 && (
          <p className="text-sm text-gray-500">
            {orders.length === 0 ? '주문 내역이 없습니다.' : '조건에 맞는 주문이 없습니다.'}
          </p>
        )}
      </ul>

      {isClaimModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded bg-white p-6 shadow-lg">
            <h2 className="mb-2 text-base font-bold">비회원 주문 연결하기</h2>
            <p className="mb-4 text-xs text-gray-500">
              회원가입 전에 비회원으로 주문하셨다면, 주문번호와 배송지 연락처로 본인 확인 후 이
              계정의 주문 내역으로 가져올 수 있어요.
            </p>
            <form onSubmit={handleClaimSubmit} className="flex flex-col gap-2">
              <input
                placeholder="주문번호 (예: G20260716-ABC123)"
                value={claimOrderNumber}
                onChange={(event) => setClaimOrderNumber(event.target.value)}
                className="rounded border border-gray-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="tel"
                inputMode="tel"
                placeholder="연락처 (예: 010-1234-5678)"
                value={claimPhone}
                onChange={(event) => setClaimPhone(event.target.value)}
                autoComplete="tel"
                className="rounded border border-gray-300 px-3 py-2 text-sm"
                required
              />
              {claimError && <p className="text-xs text-red-500">{claimError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsClaimModalOpen(false)}
                  className="rounded px-4 py-2 text-sm text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isClaiming}
                  className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
                >
                  {isClaiming ? '연결하는 중...' : '연결하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {refundRequestOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded bg-white p-6 shadow-lg">
            <h2 className="mb-2 text-base font-bold">환불 요청</h2>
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
                  className="rounded border border-gray-300 px-3 py-2 text-sm text-gray-900"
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
                  className="rounded border border-gray-300 px-3 py-2 text-sm"
                  required
                  minLength={2}
                />
              </label>
              {refundRequestError && <p className="text-xs text-red-500">{refundRequestError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeRefundRequestModal}
                  className="rounded px-4 py-2 text-sm text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRefundRequest}
                  className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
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
