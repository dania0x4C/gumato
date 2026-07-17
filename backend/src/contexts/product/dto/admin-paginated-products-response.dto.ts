import { AdminProductResponseDto } from './admin-product-response.dto';

export interface AdminPaginatedProductsResponseDto {
  items: AdminProductResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
