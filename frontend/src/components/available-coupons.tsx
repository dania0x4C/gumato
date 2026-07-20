'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

interface AvailableCoupon {
  code: string;
  description: string | null;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  validUntil: string | null;
}

const formatDiscount = (coupon: AvailableCoupon): string => {
  if (coupon.discountType === 'FIXED_AMOUNT') {
    return `${coupon.discountValue.toLocaleString()}원 할인`;
  }
  const capNote = coupon.maxDiscountAmount
    ? ` (최대 ${coupon.maxDiscountAmount.toLocaleString()}원)`
    : '';
  return `${coupon.discountValue}% 할인${capNote}`;
};

// 지금까지는 쿠폰 코드를 이미 알고 있어야만(마케팅 문자 등) 체크아웃에서 입력할 수
// 있어서, 어떤 쿠폰이 있는지 사이트 안에서 확인할 방법이 없었습니다. 체크아웃의 쿠폰
// 입력란 바로 옆에서 지금 쓸 수 있는 쿠폰을 보여주고 바로 적용할 수 있게 합니다.
export function AvailableCoupons({
  onSelect,
}: {
  onSelect: (code: string) => void;
}): JSX.Element | null {
  const [coupons, setCoupons] = useState<AvailableCoupon[]>([]);

  useEffect(() => {
    apiClient
      .get<AvailableCoupon[]>('/api/coupons')
      .then((response) => setCoupons(response.data))
      .catch(() => setCoupons([]));
  }, []);

  if (coupons.length === 0) {
    return null;
  }

  return (
    <div className="rounded border border-dashed border-brand-300 bg-brand-50 p-3 text-xs">
      <p className="mb-2 font-medium text-brand-700">지금 사용 가능한 쿠폰</p>
      <ul className="flex flex-col gap-2">
        {coupons.map((coupon) => (
          <li key={coupon.code} className="flex items-center justify-between gap-2">
            <span>
              <span className="font-mono font-bold">{coupon.code}</span> — {formatDiscount(coupon)}
              {coupon.minOrderAmount > 0 && ` (${coupon.minOrderAmount.toLocaleString()}원 이상)`}
              {coupon.description && <span className="block text-gray-500">{coupon.description}</span>}
            </span>
            <button
              type="button"
              onClick={() => onSelect(coupon.code)}
              className="whitespace-nowrap rounded border border-brand-300 bg-white px-2 py-1 text-brand-700"
            >
              적용
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
