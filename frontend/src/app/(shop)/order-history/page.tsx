'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { getOrderStatusLabel } from '@/lib/order-status';
import { getTrackingUrl } from '@/lib/courier-tracking';
import { LoginRequired } from '@/components/login-required';
import { OrderPaymentPanel } from '@/components/order-payment-panel';
import type { Payment, RefundAccountInput, RefundStatus } from '@/lib/payments';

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

const STATUS_FILTER_OPTIONS = [
  'ALL',
  'PENDING_PAYMENT',
  'PAID',
  'PREPARING',
  'SHIPPED',
  'DELIVERED',
  'CANCELED',
  'REFUNDED',
];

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

  // 가상계좌 입금 안내·결제 재시도·환불 진행 상태는 주문이 아니라 결제에 있어 함께 불러옵니다.
  const [paymentsByOrderId, setPaymentsByOrderId] = useState<Record<string, Payment>>({});

  const loadOrders = (): void => {
    if (!user) {
      return;
    }
    apiClient
      .get<OrderSummary[]>('/api/orders')
      .then((response) => setOrders(response.data))
      .catch(() => setOrders([]));
    apiClient
      .get<Payment[]>('/api/payments/mine')
      .then((response) =>
        setPaymentsByOrderId(
          Object.fromEntries(response.data.map((payment) => [payment.orderId, payment])),
        ),
      )
      .catch(() => setPaymentsByOrderId({}));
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

  const paymentActionsFor = (order: OrderSummary) => ({
    initiate: async (method: 'CARD' | 'VIRTUAL_ACCOUNT') =>
      (await apiClient.post<Payment>('/api/payments', { orderId: order.id, method })).data,
    cancel: async (body: { reason: string; refundAccount?: unknown }) =>
      (
        await apiClient.patch<{ refundStatus: RefundStatus }>(
          `/api/orders/${order.id}/cancel`,
          body,
        )
      ).data,
    requestRefund: async (body: {
      reason: string;
      reasonCategory: string;
      refundAccount?: unknown;
    }) => {
      await apiClient.patch(`/api/payments/${order.id}/request-refund`, body);
    },
    submitRefundAccount: async (refundAccount: RefundAccountInput) => {
      await apiClient.patch(`/api/payments/${order.id}/refund-account`, { refundAccount });
    },
  });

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
      <LoginRequired description="로그인하면 주문내역을 확인할 수 있어요." />
    );
  }

  return (
    <div>
      <h1 className="page-title">주문 내역</h1>
      <div className="mb-5 mt-2 flex items-center gap-4">
        <button type="button" onClick={openClaimModal} className="link text-sm">
          비회원 주문 연결하기
        </button>
        <Link href="/my-page" className="btn-ghost">
          마이페이지
        </Link>
      </div>

      <div className="mb-6 grid grid-cols-[1fr_auto] gap-2">
        <input
          type="search"
          placeholder="주문번호 또는 상품명으로 검색"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="field flex-1"
        />
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="field w-auto"
        >
          {STATUS_FILTER_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {status === 'ALL' ? '전체 상태' : getOrderStatusLabel(status)}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="error-text mb-4">{error}</p>}

      <ul className="flex flex-col gap-3">
        {filteredOrders.map((order) => (
          <li key={order.id} className="rounded-xl bg-gray-50 p-4 text-sm">
            <div className="mb-1 flex items-center justify-between">
              <span className="badge badge-soft">{getOrderStatusLabel(order.status)}</span>
              <p className="caption">{new Date(order.createdAt).toLocaleDateString('ko-KR')}</p>
            </div>
            <p className="tabular mt-2 text-xs font-semibold text-gray-400">{order.orderNumber}</p>
            <ul className="mt-2 flex flex-col gap-1 text-[14px] text-gray-700">
              {order.items.map((item) => (
                <li key={`${item.productId}:${item.optionName ?? ''}`} className="flex justify-between gap-2">
                  <span className="truncate">
                    {item.productName}
                    {item.optionName && ` (${item.optionName})`} × {item.quantity}
                  </span>
                  <span className="tabular shrink-0">
                    {(item.unitPrice * item.quantity).toLocaleString()}원
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t border-gray-200 pt-3">
              <span className="caption">
                배송비 {order.shippingFee === 0 ? '무료' : `${order.shippingFee.toLocaleString()}원`}
              </span>
              <span className="price tabular text-base">{order.totalAmount.toLocaleString()}원</span>
            </div>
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
                          className="link"
                        >
                          배송조회
                        </a>
                      </>
                    ) : null;
                  })()}
              </p>
            )}
            <OrderPaymentPanel
              order={order}
              payment={paymentsByOrderId[order.id] ?? null}
              actions={paymentActionsFor(order)}
              onChanged={loadOrders}
            />
          </li>
        ))}
        {filteredOrders.length === 0 && (
          <p className="empty-state">
            {orders.length === 0 ? '주문 내역이 없어요.' : '조건에 맞는 주문이 없어요.'}
          </p>
        )}
      </ul>

      {isClaimModalOpen && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-2 text-lg font-bold">비회원 주문 연결하기</h2>
            <p className="mb-4 text-xs text-gray-500">
              회원가입 전에 비회원으로 주문하셨다면, 주문번호와 배송지 연락처로 본인 확인 후 이
              계정의 주문 내역으로 가져올 수 있어요.
            </p>
            <form onSubmit={handleClaimSubmit} className="flex flex-col gap-2">
              <input
                placeholder="주문번호 (예: G20260716-ABC123)"
                value={claimOrderNumber}
                onChange={(event) => setClaimOrderNumber(event.target.value)}
                className="field"
                required
              />
              <input
                type="tel"
                inputMode="tel"
                placeholder="연락처 (예: 010-1234-5678)"
                value={claimPhone}
                onChange={(event) => setClaimPhone(event.target.value)}
                autoComplete="tel"
                className="field"
                required
              />
              {claimError && <p className="error-text">{claimError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsClaimModalOpen(false)}
                  className="btn btn-secondary"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isClaiming}
                  className="btn btn-primary"
                >
                  {isClaiming ? '연결하는 중...' : '연결하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
