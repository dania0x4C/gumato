import { WishlistItem } from '../domain/wishlist-item.entity';

export interface WishlistItemResponseDto {
  id: string;
  productId: string;
  productName: string;
  price: number;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: Date;
}

export const toWishlistItemResponseDto = (item: WishlistItem): WishlistItemResponseDto => ({
  id: item.id,
  productId: item.product.id,
  productName: item.product.name,
  price: Number(item.product.price),
  imageUrl: item.product.imageUrl,
  isActive: item.product.isActive,
  createdAt: item.createdAt,
});
