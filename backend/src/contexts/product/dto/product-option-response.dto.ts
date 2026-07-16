import { ProductOption } from '../domain/product-option.entity';

export interface ProductOptionResponseDto {
  id: string;
  name: string;
  price: number;
  inStock: boolean;
}

export const toProductOptionResponseDto = (option: ProductOption): ProductOptionResponseDto => ({
  id: option.id,
  name: option.name,
  price: Number(option.price),
  inStock: option.stock > 0,
});

export interface AdminProductOptionResponseDto {
  id: string;
  name: string;
  price: number;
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
  stock: option.stock,
  isActive: option.isActive,
  createdAt: option.createdAt,
});
