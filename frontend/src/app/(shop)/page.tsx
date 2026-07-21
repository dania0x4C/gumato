import { Metadata } from 'next';
import Link from 'next/link';
import { getProducts, getCategories, ProductSortOption } from '@/lib/products';
import { ProductCard } from '@/components/product-card';
import { ProductSortSelect } from '@/components/product-sort-select';
import { ChatLaunchButton } from '@/components/chat-launch-button';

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

  const [{ items, totalPages }, categories] = await Promise.all([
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
      <ChatLaunchButton />
      <section className="mb-6">
        <h1 className="text-2xl font-bold">오늘의 농산물</h1>
        <p className="mt-1 text-sm text-gray-500">산지에서 바로 보내는 신선한 농산물</p>
      </section>

      <form action="/" method="GET" className="mb-4 flex gap-2">
        {category && <input type="hidden" name="category" value={category} />}
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="어떤 농산물을 찾으세요? (예: 사과, 양파)"
          className="w-full rounded border border-gray-300 px-4 py-3 text-base"
        />
        <button
          type="submit"
          className="whitespace-nowrap rounded bg-brand-600 px-6 py-3 font-medium text-white"
        >
          검색
        </button>
      </form>

      {categories.length > 0 && (
        <nav className="mb-8 flex flex-wrap gap-2">
          <Link
            href={buildCategoryHref('')}
            className={`rounded-full px-4 py-1.5 text-sm ${
              category === '' ? 'bg-brand-600 text-white' : 'border border-gray-300 text-gray-600'
            }`}
          >
            전체
          </Link>
          {categories.map((item) => (
            <Link
              key={item}
              href={buildCategoryHref(item)}
              className={`rounded-full px-4 py-1.5 text-sm ${
                category === item
                  ? 'bg-brand-600 text-white'
                  : 'border border-gray-300 text-gray-600'
              }`}
            >
              {item}
            </Link>
          ))}
        </nav>
      )}

      <div className="mb-3 flex justify-end">
        <ProductSortSelect sort={sort} search={search} category={category} />
      </div>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {items.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
        {items.length === 0 && page > totalPages && (
          <p className="col-span-full text-sm text-gray-500">
            요청하신 페이지는 존재하지 않아요.{' '}
            <Link href="/" className="text-brand-700 underline">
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
