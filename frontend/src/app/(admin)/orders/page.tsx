'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

interface AdminOrder {
  id: string;
  status: string;
  totalAmount: number;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
}

interface AdminPayment {
  id: string;
  orderId: string;
  status: string;
  depositorName: string;
}

const ORDER_STATUSES = ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELED'];

export default function AdminOrdersPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);

  const loadData = (): void => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    apiClient
      .get<AdminPayment[]>('/api/admin/payments')
      .then((response) => setPayments(response.data));
  };

  useEffect(loadData, []);

  const handleConfirmPayment = async (paymentId: string): Promise<void> => {
    await apiClient.patch(`/api/admin/payments/${paymentId}/confirm`);
    loadData();
  };

  const handleStatusChange = async (orderId: string, status: string): Promise<void> => {
    await apiClient.patch(`/api/admin/orders/${orderId}/status`, { status });
    loadData();
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">주문/입금 확인</h1>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2">받는 분</th>
            <th>연락처</th>
            <th>배송지</th>
            <th>금액</th>
            <th>상태</th>
            <th>입금 확인</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const payment = payments.find((candidate) => candidate.orderId === order.id);
            return (
              <tr key={order.id} className="border-b border-gray-100">
                <td className="py-2">{order.recipientName}</td>
                <td>{order.recipientPhone}</td>
                <td>{order.shippingAddress}</td>
                <td>{order.totalAmount.toLocaleString()}원</td>
                <td>
                  <select
                    value={order.status}
                    onChange={(event) => handleStatusChange(order.id, event.target.value)}
                    className="rounded border border-gray-300 px-2 py-1"
                  >
                    {ORDER_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {payment && payment.status === 'PENDING' ? (
                    <button
                      type="button"
                      onClick={() => handleConfirmPayment(payment.id)}
                      className="rounded bg-brand-600 px-3 py-1 text-xs text-white"
                    >
                      입금 확인 ({payment.depositorName})
                    </button>
                  ) : (
                    <span className="text-xs text-gray-400">{payment?.status ?? '-'}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
