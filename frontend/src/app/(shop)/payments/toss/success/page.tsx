'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { useAuthStore } from '@/store/auth-store';
import type { Payment } from '@/lib/payments';
import { readGuestOrderNumber } from '@/lib/guest-order-session';
import { VirtualAccountInfo } from '@/components/virtual-account-info';

type ConfirmState = 'confirming' | 'success' | 'error';

function TossPaymentSuccess(): JSX.Element {
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const orderListHref = user ? '/order-history' : '/guest-order-lookup';
  const [state, setState] = useState<ConfirmState>('confirming');
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [guestOrderNumber, setGuestOrderNumber] = useState<string | null>(null);
  // 개발 모드(StrictMode)에서 effect가 두 번 실행돼도 승인 요청은 한 번만 보냅니다(서버도 멱등).
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) {
      return;
    }
    requested.current = true;
    setGuestOrderNumber(readGuestOrderNumber());

    // 토스 결제창이 이 페이지로 리다이렉트시키며 붙여주는 값입니다. orderId는 결제 시작 때
    // 서버가 정해 준 토스 주문 ID입니다. 금액은 서버가 저장된 주문 금액과 다시 대조합니다.
    const paymentKey = searchParams.get('paymentKey');
    const orderId = searchParams.get('orderId');
    const amount = searchParams.get('amount');

    if (!paymentKey || !orderId || !amount) {
      setState('error');
      setError('결제 정보가 올바르지 않습니다.');
      return;
    }

    apiClient
      .post<Payment>('/api/payments/toss/confirm', { orderId, paymentKey, amount: Number(amount) })
      .then(({ data }) => {
        setPayment(data);
        setState('success');
      })
      .catch((err) => {
        setState('error');
        setError(getErrorMessage(err, '결제 승인 처리 중 문제가 발생했습니다.'));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const orderNumberNotice =
    !user && guestOrderNumber ? (
      <div className="mb-4 rounded-xl bg-gray-50 p-4 text-center">
        <p className="caption">주문번호 (비회원 주문조회에 필요해요. 꼭 저장해주세요)</p>
        <p className="tabular mt-1 text-xl font-extrabold tracking-wide">{guestOrderNumber}</p>
      </div>
    ) : null;

  if (state === 'confirming') {
    return <p className="text-sm text-gray-500">결제를 확인하고 있습니다...</p>;
  }

  if (state === 'error') {
    return (
      <div>
        <p className="mb-4 text-red-500">{error}</p>
        <p className="mb-4 text-sm text-gray-500">
          결제가 정상 처리되었을 수 있으니, 주문내역에서 결제 상태를 확인해주세요. 결제가 되지
          않았다면 주문내역에서 다시 결제할 수 있어요.
        </p>
        {orderNumberNotice}
        <Link href={orderListHref} className="link">
          주문내역 확인하기
        </Link>
      </div>
    );
  }

  const isVirtualAccountIssued =
    payment?.method === 'VIRTUAL_ACCOUNT' && payment.status === 'PENDING' && payment.virtualAccount;

  return (
    <div>
      {isVirtualAccountIssued && payment?.virtualAccount ? (
        <>
          <p className="mb-4 font-medium text-brand-700">입금 계좌가 발급되었어요.</p>
          <div className="mb-4">
            <VirtualAccountInfo account={payment.virtualAccount} amount={payment.amount} />
          </div>
          <p className="mb-4 text-xs text-gray-500">
            계좌 정보는 문자로도 보내드렸고, 주문내역에서도 다시 볼 수 있어요.
          </p>
        </>
      ) : (
        <p className="mb-4 font-medium text-brand-700">결제가 완료되었습니다.</p>
      )}
      {orderNumberNotice}
      <Link href={orderListHref} className="link">
        주문내역 보러 가기
      </Link>
    </div>
  );
}

export default function TossPaymentSuccessPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="page-title mb-6">결제</h1>
      <Suspense fallback={null}>
        <TossPaymentSuccess />
      </Suspense>
    </div>
  );
}
