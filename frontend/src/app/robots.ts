import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/constants';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // 회원 전용/관리자 전용 페이지는 검색엔진에 노출할 필요가 없습니다.
      disallow: ['/my-page', '/dashboard', '/orders', '/inventory', '/users', '/coupons', '/reviews'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
