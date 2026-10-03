'use client';

import Link from 'next/link';
import { APP_NAME } from '@/lib/constants';
import { useAuthStore } from '@/store/auth-store';
import { ChevronRightIcon } from '@/components/icons';

// 넓은 PC 화면(xl, 1280px 이상)에서 쇼핑 기둥 왼쪽에 고정되는 브랜드 패널입니다. 모바일에서는 숨겨지고
// 쇼핑 기둥만 보입니다.
export function BrandPanel(): JSX.Element {
  const user = useAuthStore((state) => state.user);

  return (
    <aside className="sticky top-0 hidden h-screen w-[400px] shrink-0 flex-col justify-between py-14 text-white xl:flex">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[30px] font-black tracking-tighter">{APP_NAME}</span>
          <div className="flex items-center gap-2 text-[14px] font-bold">
            {user ? (
              <Link href="/my-page">{user.name}님</Link>
            ) : (
              <>
                <Link href="/login">로그인</Link>
                <span className="text-white/40">|</span>
                <Link href="/login?mode=register">회원가입</Link>
              </>
            )}
          </div>
        </div>

        <h1 className="mt-16 text-[52px] font-black leading-[1.12] tracking-tighter text-white">
          산지에서 바로,
          <br />
          식탁까지.
        </h1>
        <p className="mt-5 text-lg font-medium text-white/80">
          농가가 직접 고르고 포장한 제철 농산물을
          <br />
          가장 신선할 때 보내드려요.
        </p>

        <Link
          href="/guest-order-lookup"
          className="mt-10 inline-flex h-12 items-center gap-1 rounded-full bg-white px-5 text-[15px] font-bold text-brand-700"
        >
          비회원 주문조회
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>

      <div>
        <p className="text-xl font-extrabold">고객센터 1:1 문의</p>
        <p className="mt-1 text-sm text-white/70">문의를 남겨주시면 확인 후 답변드려요.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Link
            href="/inquiries"
            className="flex h-[52px] items-center justify-center rounded-xl border-2 border-white/90 text-[15px] font-bold"
          >
            1:1 문의
          </Link>
          <Link
            href="/faq"
            className="flex h-[52px] items-center justify-center rounded-xl border-2 border-white/90 text-[15px] font-bold"
          >
            FAQ
          </Link>
        </div>
      </div>
    </aside>
  );
}
