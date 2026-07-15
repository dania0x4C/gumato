import { getProducts } from '@/lib/products';
import { ProductCard } from '@/components/product-card';

export default async function ProductsPage(): Promise<JSX.Element> {
  const products = await getProducts();

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">전체 상품</h1>
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
        {products.length === 0 && (
          <p className="col-span-full text-sm text-gray-500">등록된 상품이 없습니다.</p>
        )}
      </section>
    </div>
  );
}
