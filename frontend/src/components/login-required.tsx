import Link from 'next/link';

// 로그인이 필요한 화면에서 비로그인 상태일 때 보여주는 공통 안내입니다.
export function LoginRequired({ description }: { description?: string }): JSX.Element {
  return (
    <div className="py-20 text-center">
      <p className="text-lg font-bold">로그인이 필요해요</p>
      {description && <p className="caption mt-1">{description}</p>}
      <div className="mt-6 flex justify-center gap-2">
        <Link href="/login" className="btn btn-primary">
          로그인
        </Link>
        <Link href="/login?mode=register" className="btn btn-secondary">
          회원가입
        </Link>
      </div>
    </div>
  );
}
