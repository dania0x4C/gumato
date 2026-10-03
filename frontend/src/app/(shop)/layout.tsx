import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { BrandPanel } from '@/components/layout/brand-panel';
import { FloatingActions } from '@/components/layout/floating-actions';
import { ChatLaunchButton } from '@/components/chat-launch-button';
import { ShopScale } from '@/components/layout/shop-scale';

// 넓은 PC(1280px 이상)에서는 흰 쇼핑 화면이 화면 정중앙부터 오른쪽 끝까지(화면 절반) 차지하고,
// 왼쪽 초록 영역에 브랜드 패널을 왼쪽 정렬로 둡니다. 흰 화면 안의 640px 기준 디자인은 넓어진
// 폭에 맞춰 같은 비율로 확대됩니다(ShopScale, .shop-zoom). 태블릿·좁은 PC에서는 초록 배경 가운데에 640px 기둥만,
// 모바일에서는 기둥만 꽉 차게 보여줍니다. 모든 쇼핑 화면이 같은 폭에서 그려지므로 화면마다
// 반응형 분기를 따로 둘 필요가 없습니다.
export default function ShopLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <div className="relative min-h-screen bg-brand-600">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden overflow-hidden xl:block"
      >
        <div className="absolute -left-40 top-24 h-[520px] w-[520px] rounded-[60%_40%_55%_45%] bg-brand-500/60" />
        <div className="absolute bottom-[-180px] left-[28%] h-[460px] w-[380px] rotate-12 rounded-[50%_50%_45%_55%] bg-brand-700/30" />
        <div className="absolute -right-24 top-1/3 h-[420px] w-[420px] rounded-full bg-brand-500/50" />
      </div>
      <div className="relative flex justify-center xl:justify-end">
        <div className="hidden min-w-0 flex-1 justify-start pl-[clamp(56px,7vw,168px)] pr-10 xl:flex">
          <BrandPanel />
        </div>
        <div className="shop-zoom relative flex min-h-screen w-full max-w-shop flex-col bg-white md:shadow-[0_0_40px_rgba(0,0,0,0.12)] xl:w-1/2 xl:max-w-none">
          <ShopScale />
          <Header />
          <main className="shop-px flex-1 pb-8 pt-5">{children}</main>
          <Footer />
          <FloatingActions>
            <ChatLaunchButton />
          </FloatingActions>
        </div>
      </div>
    </div>
  );
}
