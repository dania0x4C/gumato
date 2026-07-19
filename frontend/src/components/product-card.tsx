import Link from 'next/link';
import { ProductImage } from '@/components/product-image';
import type { Product } from '@/lib/products';

export function ProductCard({ product }: { product: Product }): JSX.Element {
  return (
    <Link
      href={`/products/${product.id}`}
      className="block rounded-lg border border-gray-200 p-4 transition hover:shadow-md"
    >
      <ProductImage
        src={product.imageUrl}
        alt={product.name}
        className="mb-3 aspect-square w-full rounded object-cover"
      />
      <p className="text-xs text-gray-500">{product.category}</p>
      <h3 className="font-medium">{product.name}</h3>
      {product.reviewCount > 0 && (
        <p className="text-xs text-brand-700">
          ★ {product.averageRating} <span className="text-gray-400">({product.reviewCount})</span>
        </p>
      )}
      {product.origin && <p className="text-xs text-gray-400">원산지: {product.origin}</p>}
      <p className="mt-1 font-bold text-brand-700">{product.price.toLocaleString()}원</p>
      {!product.inStock && <p className="mt-1 text-xs text-red-500">품절</p>}
      {product.inStock && product.lowStock && (
        <p className="mt-1 text-xs text-amber-600">품절임박</p>
      )}
    </Link>
  );
}
