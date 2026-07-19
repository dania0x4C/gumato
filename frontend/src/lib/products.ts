import { SERVER_API_BASE_URL } from './constants';

export interface ProductOption {
  id: string;
  name: string;
  price: number;
  inStock: boolean;
  lowStock: boolean;
  maxOrderQuantity: number;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  origin: string | null;
  storageMethod: string | null;
  price: number;
  imageUrl: string | null;
  inStock: boolean;
  lowStock: boolean;
  maxOrderQuantity: number;
  averageRating: number;
  reviewCount: number;
  options: ProductOption[];
}

export interface PaginatedProducts {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ProductSortOption = 'latest' | 'price_asc' | 'price_desc' | 'popularity';

export interface GetProductsOptions {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  sort?: ProductSortOption;
}

const EMPTY_RESULT: PaginatedProducts = { items: [], total: 0, page: 1, limit: 20, totalPages: 1 };

export async function getProducts(options: GetProductsOptions = {}): Promise<PaginatedProducts> {
  const params = new URLSearchParams();
  if (options.page) params.set('page', String(options.page));
  if (options.limit) params.set('limit', String(options.limit));
  if (options.search) params.set('search', options.search);
  if (options.category) params.set('category', options.category);
  if (options.sort) params.set('sort', options.sort);

  const response = await fetch(`${SERVER_API_BASE_URL}/api/products?${params.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    return EMPTY_RESULT;
  }
  return response.json();
}

export async function getCategories(): Promise<string[]> {
  const response = await fetch(`${SERVER_API_BASE_URL}/api/products/categories`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    return [];
  }
  return response.json();
}

export async function getProduct(id: string): Promise<Product | null> {
  const response = await fetch(`${SERVER_API_BASE_URL}/api/products/${id}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    return null;
  }
  return response.json();
}
