import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProduct } from '@/lib/products';
import { AddToCartButton } from '@/components/add-to-cart-button';
import { ProductReviews } from '@/components/product-reviews';
import { ProductImage } from '@/components/product-image';
import { StarIcon } from '@/components/icons';

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const product = await getProduct(params.id);
  if (!product) {
    return { title: '상품을 찾을 수 없습니다' };
  }
  const description = `${product.name} ${product.price.toLocaleString()}원 - ${product.description}`;
  return {
    title: product.name,
    description,
    openGraph: {
      title: product.name,
      description,
      images: product.imageUrl ? [product.imageUrl] : undefined,
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: { id: string };
}): Promise<JSX.Element> {
  const product = await getProduct(params.id);

  if (!product) {
    notFound();
  }

  return (
    <div>
      <div className="isolate -mx-4 -mt-5 bg-gray-100">
        <ProductImage
          src={product.imageUrl}
          alt={product.name}
          className="aspect-square w-full object-cover mix-blend-multiply"
        />
      </div>

      <section className="pt-6">
        <div className="flex flex-wrap gap-1">
          <span className="badge badge-soft">{product.category}</span>
          {!product.inStock && <span className="badge badge-gray">품절</span>}
          {product.inStock && product.lowStock && <span className="badge badge-accent">품절임박</span>}
        </div>
        <h1 className="mt-3 text-[24px] font-bold leading-snug tracking-tight">{product.name}</h1>
        <dl className="mt-1.5 flex flex-col gap-0.5 text-sm text-gray-500">
          {product.origin && (
            <div className="flex gap-1.5">
              <dt>원산지</dt>
              <dd className="font-medium text-gray-700">{product.origin}</dd>
            </div>
          )}
          {product.storageMethod && (
            <div className="flex gap-1.5">
              <dt>보관방법</dt>
              <dd className="font-medium text-gray-700">{product.storageMethod}</dd>
            </div>
          )}
        </dl>
        <p className="price tabular mt-4 text-[26px]">
          {product.price.toLocaleString()}
          <span className="ml-0.5 text-xl font-bold">원</span>
        </p>
        {product.reviewCount > 0 && (
          <a href="#reviews" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-gray-600">
            <StarIcon className="h-4 w-4 text-accent-500" />
            {product.averageRating}
            <span className="font-medium text-gray-400">리뷰 {product.reviewCount.toLocaleString()}개</span>
          </a>
        )}
      </section>

      <nav className="sticky top-[141px] z-20 -mx-4 mt-8 grid grid-cols-2 border-b border-gray-200 bg-white">
        <a href="#detail" className="relative py-3.5 text-center text-[15px] font-bold text-brand-700">
          상세정보
          <span className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-brand-600" />
        </a>
        <a href="#reviews" className="py-3.5 text-center text-[15px] font-semibold text-gray-400 hover:text-gray-700">
          리뷰 {product.reviewCount.toLocaleString()}
        </a>
      </nav>

      <section id="detail" className="scroll-mt-[200px] py-8">
        <p className="whitespace-pre-line text-[15px] leading-[1.8] text-gray-700">{product.description}</p>
      </section>

      <div className="divider -mx-4" />
      <ProductReviews productId={product.id} />
      <AddToCartButton product={product} />
    </div>
  );
}
