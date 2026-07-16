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
  price: number;
  imageUrl: string | null;
  inStock: boolean;
  options: ProductOptionResponseDto[];
}

export const toProductResponseDto = (product: Product): ProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  origin: product.origin,
  price: Number(product.price),
  imageUrl: product.imageUrl,
  inStock: product.stock > 0,
  options: (product.options ?? [])
    .filter((option) => option.isActive)
    .map(toProductOptionResponseDto),
});
