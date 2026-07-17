import { Product } from '../domain/product.entity';
import {
  ProductOptionResponseDto,
  toProductOptionResponseDto,
} from './product-option-response.dto';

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
  options: ProductOptionResponseDto[];
}

export const toProductResponseDto = (
  product: Product,
  lowStockThreshold: number,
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
  options: (product.options ?? [])
    .filter((option) => option.isActive)
    .map((option) => toProductOptionResponseDto(option, lowStockThreshold)),
});
