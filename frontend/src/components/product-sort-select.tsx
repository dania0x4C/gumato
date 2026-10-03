'use client';

import { useRouter } from 'next/navigation';
import type { ProductSortOption } from '@/lib/products';

const SORT_LABELS: Record<ProductSortOption, string> = {
  latest: '최신순',
  popularity: '인기순',
  price_asc: '낮은 가격순',
  price_desc: '높은 가격순',
};

export function ProductSortSelect({
  sort,
  search,
  category,
}: {
  sort: ProductSortOption;
  search: string;
  category: string;
}): JSX.Element {
  const router = useRouter();

  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>): void => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (event.target.value !== 'latest') params.set('sort', event.target.value);
    router.push(params.toString() ? `/?${params.toString()}` : '/');
  };

  return (
    <select
      value={sort}
      onChange={handleChange}
      aria-label="상품 정렬"
      className="cursor-pointer appearance-none bg-transparent pr-1 text-base font-semibold text-gray-600 focus:outline-none md:text-[13px]"
    >
      {(Object.keys(SORT_LABELS) as ProductSortOption[]).map((option) => (
        <option key={option} value={option}>
          {SORT_LABELS[option]}
        </option>
      ))}
    </select>
  );
}
