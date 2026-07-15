import { Product } from '../domain/product.entity';

export interface ProductResponseDto {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string | null;
  inStock: boolean;
}

export const toProductResponseDto = (product: Product): ProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  price: Number(product.price),
  imageUrl: product.imageUrl,
  inStock: product.stock > 0,
});
