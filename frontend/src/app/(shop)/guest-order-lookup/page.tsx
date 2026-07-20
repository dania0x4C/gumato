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
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
  paymentDueAt: string | null;
}

export default function GuestOrderLookupPage(): JSX.Element {
  const [orderNumber, setOrderNumber] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const handleSearch = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSearching) {
      return;
    }
    setError(null);
    setOrder(null);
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

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-xl font-bold">비회원 주문조회</h1>
      <p className="mb-6 text-sm text-gray-500">
        주문 완료 시 안내된 주문번호와 배송지 연락처를 입력해주세요.
      </p>

      <form onSubmit={handleSearch} className="flex flex-col gap-2">
        <input
          placeholder="주문번호 (예: G20260716-ABC123)"
          value={orderNumber}
          onChange={(event) => setOrderNumber(event.target.value)}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          type="tel"
          inputMode="tel"
          placeholder="연락처 (예: 010-1234-5678)"
          value={recipientPhone}
          onChange={(event) => setRecipientPhone(event.target.value)}
          autoComplete="tel"
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <button
          type="submit"
          disabled={isSearching}
          className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
        >
          {isSearching ? '조회 중...' : '주문 조회'}
        </button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>

      {order && (
        <div className="mt-6 rounded border border-gray-200 p-4 text-sm">
          <p className="font-bold">{order.orderNumber}</p>
          <p className="mt-1">상태: {getOrderStatusLabel(order.status)}</p>
          <p className="text-gray-500">{order.totalAmount.toLocaleString()}원</p>
          <p className="text-gray-500">받는 분: {order.recipientName}</p>
          <p className="text-gray-500">배송지: {order.shippingAddress}</p>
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
            <p className="mt-1 text-xs text-amber-600">
              입금 기한: {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지
            </p>
          )}
        </div>
      )}

      {order && (
        <div className="mt-4 rounded border border-brand-200 bg-brand-50 p-4 text-xs">
          <p className="mb-1 font-medium text-brand-700">매번 이렇게 찾아보기 번거로우셨나요?</p>
          <p className="mb-2 text-gray-600">
            회원가입 후 주문 내역 페이지에서 &lsquo;비회원 주문 연결하기&rsquo;를 이용하면, 이
            주문을 포함한 이력을 계정에서 한눈에 볼 수 있어요.
          </p>
          <Link href="/login?mode=register" className="font-medium text-brand-700 underline">
            회원가입하기
          </Link>
        </div>
      )}
    </div>
  );
}
