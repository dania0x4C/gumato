import { Product } from '../domain/product.entity';

export interface AdminProductResponseDto {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  costPrice: number;
  stock: number;
  imageUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const toAdminProductResponseDto = (product: Product): AdminProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  price: Number(product.price),
  costPrice: Number(product.costPrice),
  stock: product.stock,
  imageUrl: product.imageUrl,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});
