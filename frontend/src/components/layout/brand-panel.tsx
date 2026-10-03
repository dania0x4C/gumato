'use client';

import Link from 'next/link';
import { APP_NAME } from '@/lib/constants';
import { useAuthStore } from '@/store/auth-store';

// 넓은 PC 화면(xl, 1280px 이상)에서 쇼핑 기둥 왼쪽 초록 영역에 고정되는 브랜드 패널입니다.
// 모니터가 클수록 왼쪽 영역도 넓어지므로, 고정 크기로 두면 패널이 작고 어중간한 위치에 떠
// 보입니다. 그래서 폭·글자·버튼 크기를 화면 너비(vw)에 비례하게 키우되(clamp로 최소/최대 제한)
// 왼쪽에 붙여 배치합니다. 비회원 주문조회는 헤더 메뉴(☰)에서 제공합니다.
export function BrandPanel(): JSX.Element {
  const user = useAuthStore((state) => state.user);

  return (
    <aside className="sticky top-0 flex h-screen w-[clamp(400px,34vw,640px)] shrink-0 flex-col justify-between py-[clamp(48px,6vh,96px)] text-white">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[clamp(30px,2.1vw,44px)] font-black tracking-tighter">{APP_NAME}</span>
          <div className="flex items-center gap-2 text-[clamp(14px,0.95vw,19px)] font-bold">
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

        <h1 className="mt-[clamp(64px,8vh,128px)] text-[clamp(52px,3.7vw,88px)] font-black leading-[1.12] tracking-tighter text-white">
          산지에서 바로,
          <br />
          식탁까지.
        </h1>
        <p className="mt-[clamp(20px,1.6vw,32px)] text-[clamp(18px,1.3vw,27px)] font-medium leading-relaxed text-white/80">
          농가가 직접 고르고 포장한 제철 농산물을
          <br />
          가장 신선할 때 보내드려요.
        </p>
      </div>

      <div>
        <p className="text-[clamp(20px,1.45vw,30px)] font-extrabold">고객센터 1:1 문의</p>
        <p className="mt-1 text-[clamp(14px,0.95vw,19px)] text-white/70">
          문의를 남겨주시면 확인 후 답변드려요.
        </p>
        <div className="mt-[clamp(20px,1.4vw,28px)] grid grid-cols-2 gap-[clamp(12px,0.85vw,18px)]">
          <Link
            href="/inquiries"
            className="flex h-[clamp(52px,3.6vw,72px)] items-center justify-center rounded-[clamp(12px,0.85vw,18px)] border-2 border-white/90 text-[clamp(15px,1.05vw,21px)] font-bold transition-colors hover:bg-white/10"
          >
            1:1 문의
          </Link>
          <Link
            href="/faq"
            className="flex h-[clamp(52px,3.6vw,72px)] items-center justify-center rounded-[clamp(12px,0.85vw,18px)] border-2 border-white/90 text-[clamp(15px,1.05vw,21px)] font-bold transition-colors hover:bg-white/10"
          >
            FAQ
          </Link>
        </div>
      </div>
    </aside>
  );
}
