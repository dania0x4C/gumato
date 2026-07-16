import Link from 'next/link';
import type { Product } from '@/lib/products';

export function ProductCard({ product }: { product: Product }): JSX.Element {
  return (
    <Link
      href={`/products/${product.id}`}
      className="block rounded-lg border border-gray-200 p-4 transition hover:shadow-md"
    >
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt={product.name}
          className="mb-3 aspect-square w-full rounded object-cover"
        />
      ) : (
        <div className="mb-3 aspect-square rounded bg-gray-100" />
      )}
      <p className="text-xs text-gray-500">{product.category}</p>
      <h3 className="font-medium">{product.name}</h3>
      {product.origin && <p className="text-xs text-gray-400">원산지: {product.origin}</p>}
      <p className="mt-1 font-bold text-brand-700">{product.price.toLocaleString()}원</p>
      {!product.inStock && <p className="mt-1 text-xs text-red-500">품절</p>}
    </Link>
  );
}
