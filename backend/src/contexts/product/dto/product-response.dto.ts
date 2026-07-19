import { Product } from '../domain/product.entity';
import {
  ProductOptionResponseDto,
  toProductOptionResponseDto,
} from './product-option-response.dto';

// 장바구니 수량 상한(프론트 MAX_CART_QUANTITY)과 동일한 값이어야 합니다. 재고가 이 값
// 이상이면 항상 이 값 그대로 노출되어 정확한 재고 수가 새지 않습니다.
export const MAX_ORDER_QUANTITY = 99;

export interface ProductResponseDto {
  id: string;
  name: string;
  description: string;
  category: string;
  origin: string | null;
  storageMethod: string | null;
  price: number;
  imageUrl: string | null;
  inStock: boolean;
  lowStock: boolean;
  // min(실제 재고, MAX_ORDER_QUANTITY). 재고가 넉넉하면 항상 MAX_ORDER_QUANTITY로만
  // 보여서 정확한 재고 수는 노출되지 않고, 품절임박 상황에서만 실제 상한이 드러납니다.
  maxOrderQuantity: number;
  averageRating: number;
  reviewCount: number;
  options: ProductOptionResponseDto[];
}

export const toProductResponseDto = (
  product: Product,
  lowStockThreshold: number,
  rating: { averageRating: number; reviewCount: number } = { averageRating: 0, reviewCount: 0 },
): ProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  origin: product.origin,
  storageMethod: product.storageMethod,
  price: Number(product.price),
  imageUrl: product.imageUrl,
  inStock: product.stock > 0,
  // 정확한 재고 수는 노출하지 않고, "얼마 안 남았다"는 힌트만 boolean으로 제공합니다.
  lowStock: product.stock > 0 && product.stock <= lowStockThreshold,
  maxOrderQuantity: Math.min(product.stock, MAX_ORDER_QUANTITY),
  averageRating: rating.averageRating,
  reviewCount: rating.reviewCount,
  options: (product.options ?? [])
    .filter((option) => option.isActive)
    .map((option) => toProductOptionResponseDto(option, lowStockThreshold)),
});
