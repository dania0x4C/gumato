'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUpIcon } from '@/components/icons';

// 쇼핑 기둥 오른쪽 아래에 떠 있는 버튼 묶음입니다. 기둥 맨 끝에 sticky로 두어, 화면 전체
// 오른쪽 끝이 아니라 기둥 가장자리에 붙어 따라오게 합니다.
export function FloatingActions({ children }: { children?: React.ReactNode }): JSX.Element {
  const pathname = usePathname();
  const [showTop, setShowTop] = useState(false);
  // 상품 상세에는 화면 아래 고정 구매 바가 있어, 그 위로 띄웁니다.
  const hasBottomBar = pathname.startsWith('/products/');
  // 챗봇 버튼은 상품을 둘러보는 화면에만 띄웁니다(주문서 같은 입력 화면에서 입력칸을 가리지 않도록).
  const showChat = pathname === '/' || hasBottomBar;

  useEffect(() => {
    const onScroll = (): void => setShowTop(window.scrollY > 600);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    // 평소엔 헤더(z-40) 아래에 두고, AI 상담창이 열렸을 때만(버튼 aria-expanded) 헤더 위로 올려
    // 모바일 전체 화면 상담창이 헤더에 가리지 않게 합니다.
    <div className="pointer-events-none sticky bottom-0 z-30 h-0 has-[[aria-expanded=true]]:z-[45]">
      <div className={`pointer-events-auto absolute right-4 flex flex-col items-end gap-3 ${hasBottomBar ? 'bottom-24' : 'bottom-6'}`}>
        {showTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-700 shadow-float"
            aria-label="맨 위로"
          >
            <ArrowUpIcon className="h-5 w-5" />
          </button>
        )}
        {showChat && children}
      </div>
    </div>
  );
}
