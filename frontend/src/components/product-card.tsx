import Link from 'next/link';
import { ProductImage } from '@/components/product-image';
import { StarIcon } from '@/components/icons';
import type { Product } from '@/lib/products';

// 첫 화면 2열 그리드의 상품 카드입니다. 테두리 없이 큰 사진과 이름·가격만 보여주고,
// 재고 상태는 사진 위 배지로 올립니다.
export function ProductCard({ product }: { product: Product }): JSX.Element {
  return (
    <Link href={`/products/${product.id}`} className="group block">
      <div className="relative isolate overflow-hidden rounded-xl bg-gray-100">
        <ProductImage
          src={product.imageUrl}
          alt={product.name}
          className={`aspect-square w-full object-cover mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03] ${
            product.inStock ? '' : 'opacity-50'
          }`}
        />
        <div className="absolute left-2.5 top-2.5 flex gap-1">
          {!product.inStock && <span className="badge bg-gray-900/80 text-white">품절</span>}
          {product.inStock && product.lowStock && (
            <span className="badge badge-accent">품절임박</span>
          )}
        </div>
      </div>
      <div className="mt-3 px-0.5">
        <p className="text-[13px] font-semibold text-brand-600">{product.category}</p>
        <h3 className="mt-0.5 truncate text-base font-semibold text-gray-900">{product.name}</h3>
        <p className="price tabular mt-1 text-lg">{product.price.toLocaleString()}원</p>
        {product.reviewCount > 0 && (
          <p className="mt-0.5 flex items-center gap-0.5 text-[12px] font-medium text-gray-500">
            <StarIcon className="h-3.5 w-3.5 text-accent-500" />
            {product.averageRating}
            <span className="text-gray-400">({product.reviewCount.toLocaleString()})</span>
          </p>
        )}
      </div>
    </Link>
  );
}
