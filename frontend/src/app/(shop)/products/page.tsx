import { Metadata } from 'next';
import Link from 'next/link';
import { getProducts } from '@/lib/products';
import { ProductCard } from '@/components/product-card';

export const metadata: Metadata = {
  title: '전체 상품',
  description: '산지에서 직접 배송하는 신선한 농산물을 만나보세요.',
};

const PAGE_SIZE = 12;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: { page?: string; search?: string };
}): Promise<JSX.Element> {
  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);
  const search = searchParams.search ?? '';

  const { items, totalPages } = await getProducts({ page, limit: PAGE_SIZE, search });

  const buildPageHref = (targetPage: number): string => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    params.set('page', String(targetPage));
    return `/products?${params.toString()}`;
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">전체 상품</h1>

      <form action="/products" method="GET" className="mb-6 flex gap-2">
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="상품명 또는 설명 검색"
          className="w-full max-w-xs rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded bg-brand-600 px-4 py-2 text-sm text-white">
          검색
        </button>
      </form>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {items.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
        {items.length === 0 && page > totalPages && (
          <p className="col-span-full text-sm text-gray-500">
            요청하신 페이지는 존재하지 않아요.{' '}
            <Link href={buildPageHref(1)} className="text-brand-700 underline">
              첫 페이지로 이동
            </Link>
          </p>
        )}
        {items.length === 0 && page <= totalPages && (
          <p className="col-span-full text-sm text-gray-500">
            {search ? `'${search}'에 대한 검색 결과가 없습니다.` : '등록된 상품이 없습니다.'}
          </p>
        )}
      </section>

      {totalPages > 1 && (
        <nav className="mt-8 flex justify-center gap-2 text-sm">
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
            <Link
              key={pageNumber}
              href={buildPageHref(pageNumber)}
              className={`rounded px-3 py-1 ${
                pageNumber === page ? 'bg-brand-600 text-white' : 'border border-gray-300'
              }`}
            >
              {pageNumber}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
