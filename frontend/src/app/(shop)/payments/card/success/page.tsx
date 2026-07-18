'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { useAuthStore } from '@/store/auth-store';

type ConfirmState = 'confirming' | 'success' | 'error';

function CardPaymentSuccess(): JSX.Element {
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const orderListHref = user ? '/order-history' : '/guest-order-lookup';
  const [state, setState] = useState<ConfirmState>('confirming');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // 토스 결제창이 이 페이지로 리다이렉트시키며 붙여주는 값입니다. orderId는 결제 시작
    // 시점에 우리가 토스에 넘긴 값이라, 우리 쪽 payment.id와 같습니다.
    const paymentKey = searchParams.get('paymentKey');
    const paymentId = searchParams.get('orderId');
    const amount = searchParams.get('amount');

    if (!paymentKey || !paymentId || !amount) {
      setState('error');
      setError('결제 정보가 올바르지 않습니다.');
      return;
    }

    apiClient
      .post('/api/payments/card/confirm', { paymentId, paymentKey, amount: Number(amount) })
      .then(() => setState('success'))
      .catch((err) => {
        setState('error');
        setError(getErrorMessage(err, '결제 승인 처리 중 문제가 발생했습니다.'));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === 'confirming') {
    return <p className="text-sm text-gray-500">결제를 확인하고 있습니다...</p>;
  }

  if (state === 'error') {
    return (
      <div>
        <p className="mb-4 text-red-500">{error}</p>
        <p className="mb-4 text-sm text-gray-500">
          카드 결제는 정상 처리되었을 수 있으니, 주문내역에서 상태를 확인해주세요.
        </p>
        <Link href={orderListHref} className="text-brand-700 underline">
          주문내역 확인하기
        </Link>
      </div>
    );
  }

  return (
    <div>
      <p className="mb-4 font-medium text-brand-700">결제가 완료되었습니다.</p>
      <Link href={orderListHref} className="text-brand-700 underline">
        주문내역 보러 가기
      </Link>
    </div>
  );
}

export default function CardPaymentSuccessPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-xl font-bold">카드 결제</h1>
      <Suspense fallback={null}>
        <CardPaymentSuccess />
      </Suspense>
    </div>
  );
}
