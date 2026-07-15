'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';
import { apiClient } from '@/lib/api-client';

interface OrderSummary {
  id: string;
  status: string;
  totalAmount: number;
  createdAt: string;
}

export default function MyPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const clearCart = useCartStore((state) => state.clear);

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [depositorName, setDepositorName] = useState('');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  useEffect(() => {
    if (!user) {
      return;
    }
    apiClient
      .get<OrderSummary[]>('/api/orders')
      .then((response) => setOrders(response.data))
      .catch(() => setOrders([]));
  }, [user]);

  const handleCheckout = async (): Promise<void> => {
    setMessage(null);
    try {
      const { data: order } = await apiClient.post('/api/orders', {
        items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        recipientName,
        recipientPhone,
        shippingAddress,
      });
      await apiClient.post('/api/payments', { orderId: order.id, depositorName });
      clearCart();
      setMessage('주문이 접수되었습니다. 안내된 계좌로 입금해주시면 확인 후 배송이 시작됩니다.');
    } catch {
      setMessage('주문 처리 중 문제가 발생했습니다.');
    }
  };

  if (!user) {
    return (
      <div>
        <p className="mb-4 text-gray-600">로그인 후 이용할 수 있는 페이지입니다.</p>
        <Link href="/login" className="text-brand-700 underline">
          로그인 하러 가기
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 md:grid-cols-2">
      <section>
        <h1 className="mb-4 text-xl font-bold">장바구니</h1>
        {items.length === 0 && <p className="text-sm text-gray-500">장바구니가 비어있습니다.</p>}
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.productId}
              className="flex items-center justify-between rounded border border-gray-200 px-3 py-2"
            >
              <span>
                {item.name} x {item.quantity}
              </span>
              <div className="flex items-center gap-3">
                <span>{(item.price * item.quantity).toLocaleString()}원</span>
                <button
                  type="button"
                  onClick={() => removeItem(item.productId)}
                  className="text-xs text-gray-400"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
        {items.length > 0 && (
          <div className="mt-4 border-t border-gray-200 pt-4">
            <p className="mb-3 text-right font-bold">합계 {total.toLocaleString()}원</p>
            <div className="flex flex-col gap-2">
              <input
                placeholder="받는 분 이름"
                value={recipientName}
                onChange={(event) => setRecipientName(event.target.value)}
                className="rounded border border-gray-300 px-3 py-2"
              />
              <input
                placeholder="연락처"
                value={recipientPhone}
                onChange={(event) => setRecipientPhone(event.target.value)}
                className="rounded border border-gray-300 px-3 py-2"
              />
              <input
                placeholder="배송지 주소"
                value={shippingAddress}
                onChange={(event) => setShippingAddress(event.target.value)}
                className="rounded border border-gray-300 px-3 py-2"
              />
              <input
                placeholder="무통장 입금자명"
                value={depositorName}
                onChange={(event) => setDepositorName(event.target.value)}
                className="rounded border border-gray-300 px-3 py-2"
              />
              <button
                type="button"
                onClick={handleCheckout}
                className="rounded bg-brand-600 px-4 py-2 font-medium text-white"
              >
                주문하기
              </button>
              {message && <p className="text-sm text-gray-600">{message}</p>}
            </div>
          </div>
        )}
      </section>
      <section>
        <h2 className="mb-4 text-xl font-bold">주문 내역</h2>
        <ul className="flex flex-col gap-2">
          {orders.map((order) => (
            <li key={order.id} className="rounded border border-gray-200 px-3 py-2 text-sm">
              <p className="font-medium">{order.status}</p>
              <p className="text-gray-500">{order.totalAmount.toLocaleString()}원</p>
            </li>
          ))}
          {orders.length === 0 && <p className="text-sm text-gray-500">주문 내역이 없습니다.</p>}
        </ul>
      </section>
    </div>
  );
}
