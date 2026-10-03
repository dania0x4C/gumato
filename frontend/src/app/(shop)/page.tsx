import { Metadata } from 'next';
import Link from 'next/link';
import { getProducts, getCategories, ProductSortOption } from '@/lib/products';
import { ProductCard } from '@/components/product-card';
import { ProductSortSelect } from '@/components/product-sort-select';

export const metadata: Metadata = {
  description: '산지에서 직접 배송하는 신선한 농산물을 만나보세요.',
};

const PAGE_SIZE = 12;
const VALID_SORT_OPTIONS: ProductSortOption[] = ['latest', 'popularity', 'price_asc', 'price_desc'];

export default async function ShopHomePage({
  searchParams,
}: {
  searchParams: { page?: string; search?: string; category?: string; sort?: string };
}): Promise<JSX.Element> {
  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);
  const search = searchParams.search ?? '';
  const category = searchParams.category ?? '';
  const sort: ProductSortOption = VALID_SORT_OPTIONS.includes(
    searchParams.sort as ProductSortOption,
  )
    ? (searchParams.sort as ProductSortOption)
    : 'latest';

  const [{ items, total, totalPages }, categories] = await Promise.all([
    getProducts({ page, limit: PAGE_SIZE, search, category: category || undefined, sort }),
    getCategories(),
  ]);

  const buildPageHref = (targetPage: number): string => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (sort !== 'latest') params.set('sort', sort);
    params.set('page', String(targetPage));
    return `/?${params.toString()}`;
  };

  const buildCategoryHref = (targetCategory: string): string => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (targetCategory) params.set('category', targetCategory);
    if (sort !== 'latest') params.set('sort', sort);
    return params.toString() ? `/?${params.toString()}` : '/';
  };

  return (
    <div>
      {search ? (
        <section className="mb-5">
          <p className="eyebrow">검색 결과</p>
          <h1 className="page-title mt-1">&lsquo;{search}&rsquo;</h1>
          <Link href="/" className="btn-ghost mt-2 inline-block">
            검색 지우기
          </Link>
        </section>
      ) : (
        <section className="mb-5">
          <p className="eyebrow">오늘의 농산물</p>
          <h1 className="page-title mt-1">산지에서 바로 보내는 제철 농산물</h1>
        </section>
      )}

      {categories.length > 0 && (
        <nav className="scrollbar-none -mx-4 mb-5 flex gap-5 overflow-x-auto border-b border-gray-100 px-4">
          {['', ...categories].map((item) => {
            const isActive = category === item;
            return (
              <Link
                key={item || 'all'}
                href={buildCategoryHref(item)}
                className={`relative whitespace-nowrap pb-3 text-[15px] font-semibold ${
                  isActive ? 'text-brand-700' : 'text-gray-400 hover:text-gray-700'
                }`}
              >
                {item || '전체'}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-brand-600" />
                )}
              </Link>
            );
          })}
        </nav>
      )}

      <div className="mb-4 flex items-center justify-between">
        <p className="text-[14px] font-medium text-gray-500">
          총 <span className="font-bold text-brand-600">{total}</span>개 상품
        </p>
        <ProductSortSelect sort={sort} search={search} category={category} />
      </div>

      <section className="grid grid-cols-2 gap-x-3 gap-y-8">
        {items.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
        {items.length === 0 && page > totalPages && (
          <p className="col-span-full py-16 text-center text-sm text-gray-500">
            요청하신 페이지는 존재하지 않아요.{' '}
            <Link href="/" className="link">
              첫 페이지로 이동
            </Link>
          </p>
        )}
        {items.length === 0 && page <= totalPages && (
          <p className="col-span-full py-16 text-center text-sm text-gray-500">
            {search ? `'${search}'에 대한 검색 결과가 없어요.` : '등록된 상품이 없어요.'}
          </p>
        )}
      </section>

      {totalPages > 1 && (
        <nav className="mt-10 flex justify-center gap-1 text-sm">
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
            <Link
              key={pageNumber}
              href={buildPageHref(pageNumber)}
              className={`tabular flex h-9 min-w-9 items-center justify-center rounded-full px-3 font-semibold ${
                pageNumber === page ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-100'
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
