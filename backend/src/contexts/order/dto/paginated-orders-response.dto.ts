import { OrderResponseDto } from './order-response.dto';

export interface PaginatedOrdersResponseDto {
  items: OrderResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
