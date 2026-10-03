'use client';

import { useEffect } from 'react';

// 쇼핑 화면은 640px 폭을 기준으로 디자인했습니다. 넓은 PC(1280px 이상)에서 흰 쇼핑 화면이
// 화면 절반까지 넓어질 때, 내용이 옆으로 퍼지기만 하면 글씨·사진이 상대적으로 작아 보이므로
// 기준 디자인 전체를 같은 비율로 확대합니다(CSS zoom 배율을 --shop-zoom 변수로 전달).
// 너무 커지지 않도록 최대 1.6배로 제한합니다.
const BASE_WIDTH = 640;
const XL_BREAKPOINT = 1280;
const MAX_ZOOM = 1.6;

export function ShopScale(): null {
  useEffect(() => {
    const apply = (): void => {
      const width = window.innerWidth;
      const zoom =
        width >= XL_BREAKPOINT ? Math.min(MAX_ZOOM, Math.max(1, width / 2 / BASE_WIDTH)) : 1;
      document.documentElement.style.setProperty('--shop-zoom', zoom.toFixed(4));
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, []);
  return null;
}
