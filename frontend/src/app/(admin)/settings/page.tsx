'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

interface AppSettings {
  shippingFee: number;
  freeShippingThreshold: number;
  lowStockThreshold: number;
  updatedAt: string;
}

const EMPTY_FORM = { shippingFee: '', freeShippingThreshold: '', lowStockThreshold: '' };

export default function AdminSettingsPage(): JSX.Element {
  const [form, setForm] = useState(EMPTY_FORM);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    apiClient
      .get<AppSettings>('/api/admin/settings')
      .then((response) => {
        setForm({
          shippingFee: String(response.data.shippingFee),
          freeShippingThreshold: String(response.data.freeShippingThreshold),
          lowStockThreshold: String(response.data.lowStockThreshold),
        });
        setUpdatedAt(response.data.updatedAt);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const { data } = await apiClient.patch<AppSettings>('/api/admin/settings', {
        shippingFee: Number(form.shippingFee),
        freeShippingThreshold: Number(form.freeShippingThreshold),
        lowStockThreshold: Number(form.lowStockThreshold),
      });
      setUpdatedAt(data.updatedAt);
      setSuccessMessage('저장했습니다.');
    } catch (err) {
      setError(getErrorMessage(err, '설정 저장에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <p className="text-sm text-gray-500">불러오는 중...</p>;
  }

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">사이트 설정</h1>
      <p className="mb-6 text-sm text-gray-500">
        배송비/무료배송 기준/재고 부족 임계치를 여기서 바꾸면 재배포 없이 즉시 반영됩니다.
      </p>
      <form onSubmit={handleSubmit} className="flex max-w-sm flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          배송비 (원)
          <input
            type="number"
            min={0}
            value={form.shippingFee}
            onChange={(event) => setForm({ ...form, shippingFee: event.target.value })}
            className="rounded border border-gray-300 px-3 py-2"
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          무료배송 기준 금액 (원)
          <input
            type="number"
            min={0}
            value={form.freeShippingThreshold}
            onChange={(event) => setForm({ ...form, freeShippingThreshold: event.target.value })}
            className="rounded border border-gray-300 px-3 py-2"
            required
          />
          <span className="text-xs text-gray-400">
            상품 금액 합계(쿠폰 할인 전)가 이 금액 이상이면 배송비가 무료입니다.
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          재고 부족 임계치 (개)
          <input
            type="number"
            min={0}
            value={form.lowStockThreshold}
            onChange={(event) => setForm({ ...form, lowStockThreshold: event.target.value })}
            className="rounded border border-gray-300 px-3 py-2"
            required
          />
          <span className="text-xs text-gray-400">
            재고가 이 수량 이하로 떨어지면 대시보드/상품 목록에 재고부족으로 표시되고, 신규
            주문으로 이 수량 아래가 되는 순간 관리자에게 이메일 알림이 갑니다.
          </span>
        </label>
        {error && <p className="text-sm text-red-500">{error}</p>}
        {successMessage && <p className="text-sm text-brand-700">{successMessage}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
        >
          {isSubmitting ? '저장 중...' : '저장'}
        </button>
        {updatedAt && (
          <p className="text-xs text-gray-400">
            마지막 수정: {new Date(updatedAt).toLocaleString('ko-KR')}
          </p>
        )}
      </form>
    </div>
  );
}
