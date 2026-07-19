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
  // 프론트가 재고 임계치를 하드코딩해두면 관리자가 환경변수로 임계치를 바꿔도
  // 화면 계산이 따라오지 않는 문제가 있어, 실제 설정값으로 서버가 계산해 내려줍니다.
  lowStock: boolean;
  imageUrl: string | null;
  isActive: boolean;
  groupId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const toAdminProductResponseDto = (
  product: Product,
  lowStockThreshold: number,
): AdminProductResponseDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  origin: product.origin,
  storageMethod: product.storageMethod,
  price: Number(product.price),
  costPrice: Number(product.costPrice),
  stock: product.stock,
  lowStock: product.stock > 0 && product.stock <= lowStockThreshold,
  imageUrl: product.imageUrl,
  isActive: product.isActive,
  groupId: product.groupId,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});
