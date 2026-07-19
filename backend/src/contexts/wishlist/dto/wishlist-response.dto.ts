import { WishlistItem } from '../domain/wishlist-item.entity';
import {
  ProductOptionResponseDto,
  toProductOptionResponseDto,
} from '../../product/dto/product-option-response.dto';
import { MAX_ORDER_QUANTITY } from '../../product/dto/product-response.dto';

export interface WishlistItemResponseDto {
  id: string;
  productId: string;
  productName: string;
  price: number;
  imageUrl: string | null;
  isActive: boolean;
  // 위시리스트에서 바로 장바구니에 담을 수 있으려면 상품 상세와 동일한 재고 정보가 필요합니다.
  inStock: boolean;
  lowStock: boolean;
  maxOrderQuantity: number;
  options: ProductOptionResponseDto[];
  createdAt: Date;
}

export const toWishlistItemResponseDto = (
  item: WishlistItem,
  lowStockThreshold: number,
): WishlistItemResponseDto => ({
  id: item.id,
  productId: item.product.id,
  productName: item.product.name,
  price: Number(item.product.price),
  imageUrl: item.product.imageUrl,
  isActive: item.product.isActive,
  inStock: item.product.stock > 0,
  lowStock: item.product.stock > 0 && item.product.stock <= lowStockThreshold,
  maxOrderQuantity: Math.min(item.product.stock, MAX_ORDER_QUANTITY),
  options: (item.product.options ?? [])
    .filter((option) => option.isActive)
    .map((option) => toProductOptionResponseDto(option, lowStockThreshold)),
  createdAt: item.createdAt,
});
