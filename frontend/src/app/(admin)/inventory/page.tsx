'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

interface AdminProduct {
  id: string;
  name: string;
  category: string;
  price: number;
  costPrice: number;
  stock: number;
  imageUrl: string | null;
}

const EMPTY_FORM = {
  name: '',
  category: '',
  description: '',
  price: '',
  costPrice: '',
  stock: '',
  imageUrl: '',
};

export default function InventoryPage(): JSX.Element {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadProducts = (): void => {
    apiClient.get<AdminProduct[]>('/api/admin/products').then((response) => setProducts(response.data));
  };

  useEffect(loadProducts, []);

  const handleCreate = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    await apiClient.post('/api/admin/products', {
      name: form.name,
      category: form.category,
      description: form.description,
      price: Number(form.price),
      costPrice: Number(form.costPrice),
      stock: Number(form.stock),
      imageUrl: form.imageUrl || undefined,
    });
    setForm(EMPTY_FORM);
    loadProducts();
  };

  const handleStockChange = async (id: string, stock: number): Promise<void> => {
    await apiClient.patch(`/api/admin/products/${id}`, { stock });
    loadProducts();
  };

  const handleDelete = async (id: string): Promise<void> => {
    await apiClient.delete(`/api/admin/products/${id}`);
    loadProducts();
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">상품/재고 관리</h1>

      <form onSubmit={handleCreate} className="mb-8 grid grid-cols-2 gap-2 rounded border border-gray-200 p-4 md:grid-cols-3">
        <input
          placeholder="상품명"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="카테고리"
          value={form.category}
          onChange={(event) => setForm({ ...form, category: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="판매가"
          type="number"
          value={form.price}
          onChange={(event) => setForm({ ...form, price: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="원가"
          type="number"
          value={form.costPrice}
          onChange={(event) => setForm({ ...form, costPrice: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="재고"
          type="number"
          value={form.stock}
          onChange={(event) => setForm({ ...form, stock: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="이미지 URL (예: /products/apple.svg)"
          value={form.imageUrl}
          onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
          className="col-span-2 rounded border border-gray-300 px-3 py-2 md:col-span-3"
        />
        <input
          placeholder="설명"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          className="col-span-2 rounded border border-gray-300 px-3 py-2 md:col-span-3"
          required
        />
        <button type="submit" className="col-span-2 rounded bg-brand-600 px-4 py-2 font-medium text-white md:col-span-3">
          상품 등록
        </button>
      </form>

      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2">사진</th>
            <th>상품명</th>
            <th>카테고리</th>
            <th>판매가</th>
            <th>원가</th>
            <th>재고</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id} className="border-b border-gray-100">
              <td className="py-2">
                {product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="h-10 w-10 rounded object-cover"
                  />
                ) : (
                  <div className="h-10 w-10 rounded bg-gray-100" />
                )}
              </td>
              <td>{product.name}</td>
              <td>{product.category}</td>
              <td>{product.price.toLocaleString()}원</td>
              <td>{product.costPrice.toLocaleString()}원</td>
              <td>
                <input
                  type="number"
                  defaultValue={product.stock}
                  className="w-20 rounded border border-gray-300 px-2 py-1"
                  onBlur={(event) => handleStockChange(product.id, Number(event.target.value))}
                />
              </td>
              <td>
                <button type="button" onClick={() => handleDelete(product.id)} className="text-xs text-red-500">
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
