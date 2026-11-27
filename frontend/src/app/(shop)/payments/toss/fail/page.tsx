'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { readGuestOrderNumber } from '@/lib/guest-order-session';

// 고객이 결제창을 닫으면 PAY_PROCESS_CANCELED, 그 밖의 실패는 토스 오류 코드와 메시지가
// 쿼리로 넘어옵니다. 결제가 안 됐으므로 주문은 결제 대기로 남아 있고 다시 결제할 수 있습니다.
function TossPaymentFail(): JSX.Element {
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const [guestOrderNumber, setGuestOrderNumber] = useState<string | null>(null);
  const code = searchParams.get('code');
  const message =
    code === 'PAY_PROCESS_CANCELED' || code === 'USER_CANCEL'
      ? '결제를 취소하셨어요.'
      : (searchParams.get('message') ?? '결제에 실패했습니다.');

  useEffect(() => {
    setGuestOrderNumber(readGuestOrderNumber());
  }, []);

  return (
    <div>
      <p className="mb-4 text-red-500">{message}</p>
      <p className="mb-4 text-sm text-gray-500">
        주문은 아직 결제 대기 상태로 남아있어요. {user ? '주문내역' : '비회원 주문조회'}에서 다시
        결제하거나 다른 결제수단을 선택할 수 있어요. 일정 시간 안에 결제하지 않으면 주문이 자동
        취소됩니다.
      </p>
      {!user && guestOrderNumber && (
        <div className="mb-4 rounded-xl bg-gray-50 p-4 text-center">
          <p className="caption">주문번호</p>
          <p className="tabular mt-1 text-xl font-extrabold tracking-wide">{guestOrderNumber}</p>
        </div>
      )}
      <Link href={user ? '/order-history' : '/guest-order-lookup'} className="link">
        {user ? '주문내역에서 다시 결제하기' : '비회원 주문조회에서 다시 결제하기'}
      </Link>
    </div>
  );
}

export default function TossPaymentFailPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="page-title mb-6">결제</h1>
      <Suspense fallback={null}>
        <TossPaymentFail />
      </Suspense>
    </div>
  );
}
