'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { getOrderStatusLabel } from '@/lib/order-status';
import { getTrackingUrl } from '@/lib/courier-tracking';
import { OrderPaymentPanel, type PaymentPanelActions } from '@/components/order-payment-panel';
import type { Payment, RefundStatus } from '@/lib/payments';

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

export default function GuestOrderLookupPage(): JSX.Element {
  const [orderNumber, setOrderNumber] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [payment, setPayment] = useState<Payment | null>(null);
  // 조회에 성공한 주문번호+연락처입니다. 입력칸을 고친 뒤에도 조회된 주문 기준으로 동작하도록 따로 둡니다.
  const [identity, setIdentity] = useState<{ orderNumber: string; recipientPhone: string } | null>(
    null,
  );

  const loadOrder = async (lookup: {
    orderNumber: string;
    recipientPhone: string;
  }): Promise<void> => {
    const [{ data: foundOrder }, { data: foundPayment }] = await Promise.all([
      apiClient.post<GuestOrder>('/api/orders/guest/lookup', lookup),
      apiClient.post<Payment | null>('/api/payments/guest/lookup', lookup),
    ]);
    setOrder(foundOrder);
    setPayment(foundPayment || null);
    setIdentity(lookup);
  };

  const handleSearch = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSearching) {
      return;
    }
    setError(null);
    setOrder(null);
    setPayment(null);
    setIsSearching(true);
    try {
      await loadOrder({ orderNumber: orderNumber.trim(), recipientPhone: recipientPhone.trim() });
    } catch (err) {
      setError(getErrorMessage(err, '주문 조회에 실패했습니다.'));
    } finally {
      setIsSearching(false);
    }
  };

  const paymentActions: PaymentPanelActions | null = identity
    ? {
        initiate: async (method) =>
          (await apiClient.post<Payment>('/api/payments/guest', { ...identity, method })).data,
        cancel: async (body) =>
          (
            await apiClient.post<{ refundStatus: RefundStatus }>('/api/orders/guest/cancel', {
              ...identity,
              ...body,
            })
          ).data,
        requestRefund: async (body) => {
          await apiClient.patch('/api/payments/guest/request-refund', { ...identity, ...body });
        },
        submitRefundAccount: async (refundAccount) => {
          await apiClient.patch('/api/payments/guest/refund-account', { ...identity, refundAccount });
        },
      }
    : null;

  const reload = (): void => {
    if (identity) {
      loadOrder(identity).catch((err) =>
        setError(getErrorMessage(err, '주문 조회에 실패했습니다.')),
      );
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
          {paymentActions && (
            <OrderPaymentPanel
              order={order}
              payment={payment}
              actions={paymentActions}
              onChanged={reload}
            />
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

    </div>
  );
}
