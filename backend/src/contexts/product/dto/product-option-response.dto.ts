import { ProductOption } from '../domain/product-option.entity';
import { MAX_ORDER_QUANTITY } from './product-response.dto';

export interface ProductOptionResponseDto {
  id: string;
  name: string;
  price: number;
  inStock: boolean;
  lowStock: boolean;
  maxOrderQuantity: number;
}

export const toProductOptionResponseDto = (
  option: ProductOption,
  lowStockThreshold: number,
): ProductOptionResponseDto => ({
  id: option.id,
  name: option.name,
  price: Number(option.price),
  inStock: option.stock > 0,
  // 정확한 재고 수는 노출하지 않고, "얼마 안 남았다"는 힌트만 boolean으로 제공합니다.
  lowStock: option.stock > 0 && option.stock <= lowStockThreshold,
  maxOrderQuantity: Math.min(option.stock, MAX_ORDER_QUANTITY),
});

export interface AdminProductOptionResponseDto {
  id: string;
  name: string;
  price: number;
  costPrice: number | null;
  stock: number;
  isActive: boolean;
  createdAt: Date;
}

export const toAdminProductOptionResponseDto = (
  option: ProductOption,
): AdminProductOptionResponseDto => ({
  id: option.id,
  name: option.name,
  price: Number(option.price),
  costPrice: option.costPrice === null ? null : Number(option.costPrice),
  stock: option.stock,
  isActive: option.isActive,
  createdAt: option.createdAt,
});
