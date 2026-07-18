'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';

function CardPaymentFail(): JSX.Element {
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const message = searchParams.get('message') ?? '결제가 취소되었거나 실패했습니다.';

  return (
    <div>
      <p className="mb-4 text-red-500">{message}</p>
      <p className="mb-4 text-sm text-gray-500">
        주문은 아직 결제 대기 상태로 남아있어요. 다시 시도하거나 다른 결제수단을 선택해주세요.
      </p>
      <Link href={user ? '/my-page' : '/guest-order-lookup'} className="text-brand-700 underline">
        {user ? '마이페이지로 돌아가기' : '비회원 주문조회로 돌아가기'}
      </Link>
    </div>
  );
}

export default function CardPaymentFailPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-xl font-bold">카드 결제</h1>
      <Suspense fallback={null}>
        <CardPaymentFail />
      </Suspense>
    </div>
  );
}
