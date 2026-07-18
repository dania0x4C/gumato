import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProduct } from '@/lib/products';
import { AddToCartButton } from '@/components/add-to-cart-button';
import { ProductReviews } from '@/components/product-reviews';
import { ProductImage } from '@/components/product-image';
import { WishlistButton } from '@/components/wishlist-button';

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
      <div className="grid gap-8 md:grid-cols-2">
        <ProductImage
          src={product.imageUrl}
          alt={product.name}
          className="aspect-square w-full rounded-lg object-cover"
        />
        <div>
          <p className="text-sm text-gray-500">{product.category}</p>
          <h1 className="mt-1 text-2xl font-bold">{product.name}</h1>
          {product.origin && (
            <p className="mt-1 text-sm text-gray-500">원산지: {product.origin}</p>
          )}
          {product.storageMethod && (
            <p className="mt-1 text-sm text-gray-500">보관방법: {product.storageMethod}</p>
          )}
          <p className="mt-4 text-2xl font-bold text-brand-700">
            {product.price.toLocaleString()}원
          </p>
          <p className="mt-6 whitespace-pre-line text-gray-700">{product.description}</p>
          <div className="mt-8 flex flex-col gap-3">
            <AddToCartButton product={product} />
            <WishlistButton productId={product.id} />
          </div>
        </div>
      </div>
      <ProductReviews productId={product.id} />
    </div>
  );
}
