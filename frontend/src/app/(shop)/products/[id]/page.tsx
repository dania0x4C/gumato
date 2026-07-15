import { notFound } from 'next/navigation';
import { getProduct } from '@/lib/products';
import { AddToCartButton } from '@/components/add-to-cart-button';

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
    <div className="grid gap-8 md:grid-cols-2">
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt={product.name}
          className="aspect-square w-full rounded-lg object-cover"
        />
      ) : (
        <div className="aspect-square rounded-lg bg-gray-100" />
      )}
      <div>
        <p className="text-sm text-gray-500">{product.category}</p>
        <h1 className="mt-1 text-2xl font-bold">{product.name}</h1>
        <p className="mt-4 text-2xl font-bold text-brand-700">
          {product.price.toLocaleString()}원
        </p>
        <p className="mt-6 whitespace-pre-line text-gray-700">{product.description}</p>
        <div className="mt-8">
          <AddToCartButton product={product} />
        </div>
      </div>
    </div>
  );
}
