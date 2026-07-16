import { ProductResponseDto } from './product-response.dto';

export interface PaginatedProductsResponseDto {
  items: ProductResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
