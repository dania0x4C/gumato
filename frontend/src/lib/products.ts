import { SERVER_API_BASE_URL } from './constants';

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string | null;
  inStock: boolean;
}

export async function getProducts(): Promise<Product[]> {
  const response = await fetch(`${SERVER_API_BASE_URL}/api/products`, { cache: 'no-store' });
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
