import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/constants';
import { getProducts } from '@/lib/products';

const STATIC_ROUTES = [
  '',
  '/products',
  '/login',
  '/guest-order',
  '/guest-order-lookup',
  '/terms',
  '/privacy',
  '/refund-policy',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
  }));

  const toEntries = (items: { id: string }[]): MetadataRoute.Sitemap =>
    items.map((product) => ({
      url: `${SITE_URL}/products/${product.id}`,
      lastModified: new Date(),
    }));

  const firstPage = await getProducts({ page: 1, limit: 100 });
  const productEntries: MetadataRoute.Sitemap = [...toEntries(firstPage.items)];

  for (let page = 2; page <= firstPage.totalPages; page += 1) {
    const { items } = await getProducts({ page, limit: 100 });
    productEntries.push(...toEntries(items));
  }

  return [...staticEntries, ...productEntries];
}
