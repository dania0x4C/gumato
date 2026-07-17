'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

interface AdminOrder {
  id: string;
  status: string;
  totalAmount: number;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
}

interface AdminPayment {
  id: string;
  orderId: string;
  status: string;
  depositorName: string;
}

// PREPARING -> SHIPPED 전이는 송장 등록과 함께 이뤄져야 해서 별도 버튼으로 분리했습니다.
// 배송 완료/취소도 각각 종결 상태이며, 취소는 사유 입력이 필요해 별도 버튼으로 분리했습니다.
const NEXT_STATUS: Record<string, string | null> = {
  PENDING_PAYMENT: 'PAID',
  PAID: 'PREPARING',
  PREPARING: null,
  SHIPPED: 'DELIVERED',
  DELIVERED: null,
  CANCELED: null,
};

const CANCELABLE_STATUSES = ['PENDING_PAYMENT', 'PAID', 'PREPARING'];

export default function AdminOrdersPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadData = (): void => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    apiClient
      .get<AdminPayment[]>('/api/admin/payments')
      .then((response) => setPayments(response.data));
  };

  useEffect(loadData, []);

  const handleConfirmPayment = async (paymentId: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/confirm`);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '입금 확인 처리에 실패했습니다.'));
    }
  };

  const handleRefund = async (paymentId: string): Promise<void> => {
    const reason = window.prompt('환불 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/refund`, { reason });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '환불 처리에 실패했습니다.'));
    }
  };

  const handleAdvanceStatus = async (orderId: string, nextStatus: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/status`, { status: nextStatus });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '주문 상태 변경에 실패했습니다.'));
    }
  };

  const handleCancelOrder = async (orderId: string): Promise<void> => {
    const reason = window.prompt('취소 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/cancel`, { reason });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '주문 취소에 실패했습니다.'));
    }
  };

  const handleRegisterShipment = async (orderId: string): Promise<void> => {
    const courier = window.prompt('택배사를 입력해주세요. (예: CJ대한통운)');
    if (!courier) {
      return;
    }
    const trackingNumber = window.prompt('송장번호를 입력해주세요.');
    if (!trackingNumber) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/shipment`, { courier, trackingNumber });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '송장 등록에 실패했습니다.'));
    }
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">주문/입금 확인</h1>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2">받는 분</th>
            <th>연락처</th>
            <th>배송지</th>
            <th>금액</th>
            <th>상태</th>
            <th>입금/환불</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const payment = payments.find((candidate) => candidate.orderId === order.id);
            const nextStatus = NEXT_STATUS[order.status];
            return (
              <tr key={order.id} className="border-b border-gray-100">
                <td className="py-2">{order.recipientName}</td>
                <td>{order.recipientPhone}</td>
                <td>{order.shippingAddress}</td>
                <td>{order.totalAmount.toLocaleString()}원</td>
                <td>
                  <p>{order.status}</p>
                  {order.status === 'CANCELED' && order.cancelReason && (
                    <p className="text-xs text-gray-400">사유: {order.cancelReason}</p>
                  )}
                  {order.trackingNumber && (
                    <p className="text-xs text-gray-400">
                      {order.courier} {order.trackingNumber}
                    </p>
                  )}
                </td>
                <td>
                  {payment && payment.status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => handleConfirmPayment(payment.id)}
                      className="rounded bg-brand-600 px-3 py-1 text-xs text-white"
                    >
                      입금 확인 ({payment.depositorName})
                    </button>
                  )}
                  {payment && payment.status === 'CONFIRMED' && (
                    <button
                      type="button"
                      onClick={() => handleRefund(payment.id)}
                      className="rounded border border-red-300 px-3 py-1 text-xs text-red-500"
                    >
                      환불 처리
                    </button>
                  )}
                  {payment && (payment.status === 'REFUNDED' || payment.status === 'CANCELED') && (
                    <span className="text-xs text-gray-400">{payment.status}</span>
                  )}
                  {!payment && <span className="text-xs text-gray-400">-</span>}
                </td>
                <td className="flex flex-col items-start gap-1 py-2">
                  {nextStatus && (
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(order.id, nextStatus)}
                      className="text-xs text-brand-700"
                    >
                      {nextStatus}로 변경
                    </button>
                  )}
                  {order.status === 'PREPARING' && (
                    <button
                      type="button"
                      onClick={() => handleRegisterShipment(order.id)}
                      className="text-xs text-brand-700"
                    >
                      송장 등록(배송 시작)
                    </button>
                  )}
                  {CANCELABLE_STATUSES.includes(order.status) && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(order.id)}
                      className="text-xs text-red-500"
                    >
                      주문 취소
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
