'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

interface AdminOrder {
  id: string;
  status: string;
  totalAmount: number;
}

interface AdminProduct {
  id: string;
  stock: number;
}

const LOW_STOCK_THRESHOLD = 5;

export default function DashboardPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);

  useEffect(() => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    apiClient
      .get<AdminProduct[]>('/api/admin/products')
      .then((response) => setProducts(response.data));
  }, []);

  const revenue = orders
    .filter((order) => order.status !== 'PENDING_PAYMENT' && order.status !== 'CANCELED')
    .reduce((sum, order) => sum + order.totalAmount, 0);
  const lowStockCount = products.filter((product) => product.stock <= LOW_STOCK_THRESHOLD).length;

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">대시보드</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="전체 주문" value={`${orders.length}건`} />
        <StatCard label="매출" value={`${revenue.toLocaleString()}원`} />
        <StatCard label="등록 상품" value={`${products.length}개`} />
        <StatCard label="재고 부족" value={`${lowStockCount}개`} />
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}
