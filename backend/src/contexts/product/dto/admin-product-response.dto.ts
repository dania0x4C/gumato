import { Product } from '../domain/product.entity';

export interface AdminProductResponseDto {
  id: string;
  name: string;
  description: string;
  category: string;
  origin: string | null;
  storageMethod: string | null;
  price: number;
  costPrice: number;
  stock: number;
  imageUrl: string | null;
  isActive: boolean;
  groupId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const toAdminProductResponseDto = (product: Product): AdminProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  origin: product.origin,
  storageMethod: product.storageMethod,
  price: Number(product.price),
  costPrice: Number(product.costPrice),
  stock: product.stock,
  imageUrl: product.imageUrl,
  isActive: product.isActive,
  groupId: product.groupId,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});
