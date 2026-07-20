'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

interface AdminCoupon {
  id: string;
  code: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  validFrom: string | null;
  validUntil: string | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
}

type CouponSortBy = 'newest' | 'oldest' | 'usedCount' | 'validUntil';

const SORT_LABELS: Record<CouponSortBy, string> = {
  newest: '등록 최신순',
  oldest: '등록 오래된순',
  usedCount: '사용 많은순',
  validUntil: '마감 임박순',
};

const EMPTY_FORM = {
  code: '',
  description: '',
  discountType: 'PERCENTAGE' as DiscountType,
  discountValue: '',
  maxDiscountAmount: '',
  minOrderAmount: '',
  validFrom: '',
  validUntil: '',
  usageLimit: '',
  perUserLimit: '',
};

export default function AdminCouponsPage(): JSX.Element {
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sortBy, setSortBy] = useState<CouponSortBy>('newest');

  const loadCoupons = (): void => {
    apiClient.get<AdminCoupon[]>('/api/admin/coupons').then((response) => setCoupons(response.data));
  };

  useEffect(loadCoupons, []);

  const sortedCoupons = useMemo(() => {
    return [...coupons].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'usedCount':
          return b.usedCount - a.usedCount;
        case 'validUntil': {
          // 마감일이 없는(무제한) 쿠폰은 급할 게 없으니 맨 뒤로 보냅니다.
          const aTime = a.validUntil ? new Date(a.validUntil).getTime() : Number.POSITIVE_INFINITY;
          const bTime = b.validUntil ? new Date(b.validUntil).getTime() : Number.POSITIVE_INFINITY;
          return aTime - bTime;
        }
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [coupons, sortBy]);

  const handleCreate = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await apiClient.post('/api/admin/coupons', {
        code: form.code,
        description: form.description || undefined,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        maxDiscountAmount: form.maxDiscountAmount ? Number(form.maxDiscountAmount) : undefined,
        minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : undefined,
        validFrom: form.validFrom || undefined,
        validUntil: form.validUntil || undefined,
        usageLimit: form.usageLimit ? Number(form.usageLimit) : undefined,
        perUserLimit: form.perUserLimit ? Number(form.perUserLimit) : undefined,
      });
      setForm(EMPTY_FORM);
      loadCoupons();
    } catch (err) {
      setError(getErrorMessage(err, '쿠폰 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (coupon: AdminCoupon): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/coupons/${coupon.id}`, { isActive: !coupon.isActive });
      loadCoupons();
    } catch (err) {
      setError(getErrorMessage(err, '쿠폰 상태 변경에 실패했습니다.'));
    }
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">쿠폰 관리</h1>

      <form
        onSubmit={handleCreate}
        className="mb-8 grid grid-cols-2 gap-2 rounded border border-gray-200 p-4 md:grid-cols-3"
      >
        <input
          placeholder="쿠폰 코드 (예: WELCOME3000)"
          value={form.code}
          onChange={(event) => setForm({ ...form, code: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <select
          value={form.discountType}
          onChange={(event) =>
            setForm({ ...form, discountType: event.target.value as DiscountType })
          }
          className="rounded border border-gray-300 px-3 py-2"
        >
          <option value="PERCENTAGE">비율 할인 (%)</option>
          <option value="FIXED_AMOUNT">정액 할인 (원)</option>
        </select>
        <input
          placeholder={form.discountType === 'PERCENTAGE' ? '할인율 (예: 10)' : '할인 금액 (원)'}
          type="number"
          min={1}
          value={form.discountValue}
          onChange={(event) => setForm({ ...form, discountValue: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        {form.discountType === 'PERCENTAGE' && (
          <input
            placeholder="최대 할인 금액(선택, 원)"
            type="number"
            min={0}
            value={form.maxDiscountAmount}
            onChange={(event) => setForm({ ...form, maxDiscountAmount: event.target.value })}
            className="rounded border border-gray-300 px-3 py-2"
          />
        )}
        <input
          placeholder="최소 주문금액(선택, 원)"
          type="number"
          min={0}
          value={form.minOrderAmount}
          onChange={(event) => setForm({ ...form, minOrderAmount: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
        />
        <input
          placeholder="사용 한도(선택, 전체 발급 개수)"
          type="number"
          min={1}
          value={form.usageLimit}
          onChange={(event) => setForm({ ...form, usageLimit: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
        />
        <input
          placeholder="1인당 사용 한도(선택, 연락처 기준)"
          type="number"
          min={1}
          value={form.perUserLimit}
          onChange={(event) => setForm({ ...form, perUserLimit: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
        />
        <label className="flex flex-col text-xs text-gray-500">
          시작일(선택)
          <input
            type="date"
            value={form.validFrom}
            onChange={(event) => setForm({ ...form, validFrom: event.target.value })}
            className="mt-1 rounded border border-gray-300 px-3 py-2 text-sm text-gray-900"
          />
        </label>
        <label className="flex flex-col text-xs text-gray-500">
          종료일(선택)
          <input
            type="date"
            value={form.validUntil}
            onChange={(event) => setForm({ ...form, validUntil: event.target.value })}
            className="mt-1 rounded border border-gray-300 px-3 py-2 text-sm text-gray-900"
          />
        </label>
        <input
          placeholder="설명(선택, 관리자용 메모)"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          className="col-span-2 rounded border border-gray-300 px-3 py-2 md:col-span-3"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="col-span-2 rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300 md:col-span-3"
        >
          {isSubmitting ? '등록 중...' : '쿠폰 등록'}
        </button>
      </form>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <div className="mb-3 flex justify-end">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-gray-600">정렬</span>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as CouponSortBy)}
            className="rounded border border-gray-300 px-3 py-2"
          >
            {(Object.keys(SORT_LABELS) as CouponSortBy[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">코드</th>
              <th>할인</th>
              <th>조건</th>
              <th>사용</th>
              <th>상태</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sortedCoupons.map((coupon) => (
              <tr
                key={coupon.id}
                className={`border-b border-gray-100 ${coupon.isActive ? '' : 'opacity-50'}`}
              >
                <td className="py-2">
                  <span className="font-mono font-medium">{coupon.code}</span>
                  {coupon.description && (
                    <p className="text-xs text-gray-400">{coupon.description}</p>
                  )}
                </td>
                <td>
                  {coupon.discountType === 'PERCENTAGE'
                    ? `${coupon.discountValue}%${coupon.maxDiscountAmount ? ` (최대 ${coupon.maxDiscountAmount.toLocaleString()}원)` : ''}`
                    : `${coupon.discountValue.toLocaleString()}원`}
                </td>
                <td className="text-xs text-gray-500">
                  {coupon.minOrderAmount > 0 && (
                    <p>{coupon.minOrderAmount.toLocaleString()}원 이상</p>
                  )}
                  {(coupon.validFrom || coupon.validUntil) && (
                    <p>
                      {coupon.validFrom ? new Date(coupon.validFrom).toLocaleDateString('ko-KR') : '제한없음'}
                      {' ~ '}
                      {coupon.validUntil ? new Date(coupon.validUntil).toLocaleDateString('ko-KR') : '제한없음'}
                    </p>
                  )}
                </td>
                <td className="text-xs text-gray-500">
                  <p>
                    {coupon.usedCount}
                    {coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''}
                  </p>
                  {coupon.perUserLimit && <p>1인당 {coupon.perUserLimit}회</p>}
                </td>
                <td>
                  <span
                    className={
                      coupon.isActive
                        ? 'rounded bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700'
                        : 'rounded bg-gray-100 px-2 py-1 text-xs text-gray-500'
                    }
                  >
                    {coupon.isActive ? '사용 가능' : '중지됨'}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(coupon)}
                    className="text-xs text-red-500"
                  >
                    {coupon.isActive ? '중지' : '재개'}
                  </button>
                </td>
              </tr>
            ))}
            {sortedCoupons.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-sm text-gray-500">
                  등록된 쿠폰이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
