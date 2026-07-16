import { getProducts } from '@/lib/products';
import { ProductCard } from '@/components/product-card';

export default async function ShopHomePage(): Promise<JSX.Element> {
  const { items } = await getProducts({ limit: 8 });

  return (
    <div>
      <section className="mb-8">
        <h1 className="text-2xl font-bold">오늘의 농산물</h1>
        <p className="mt-1 text-sm text-gray-500">산지에서 바로 보내는 신선한 농산물</p>
      </section>
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {items.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
        {items.length === 0 && (
          <p className="col-span-full text-sm text-gray-500">등록된 상품이 없습니다.</p>
        )}
      </section>
    </div>
  );
}
