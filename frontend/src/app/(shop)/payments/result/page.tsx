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

type ResultState = 'loading' | 'success' | 'error';
// 결과 조회는 로그인 없이 되므로 서버가 화면에 필요한 값만 내려줍니다.
type PaymentResult = Pick<Payment, 'method' | 'status' | 'amount' | 'virtualAccount'>;

// 나이스페이 결제창 → 백엔드(승인) → 이 페이지 순서로 옵니다. 백엔드가 승인 결과를 쿼리로
// 넘겨주며(실패면 error), 성공이면 결제사 주문 ID(orderId)로 결과(가상계좌 정보 등)를 조회합니다.
function PaymentResult(): JSX.Element {
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const orderListHref = user ? '/order-history' : '/guest-order-lookup';
  const [state, setState] = useState<ResultState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  const [guestOrderNumber, setGuestOrderNumber] = useState<string | null>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) {
      return;
    }
    requested.current = true;
    setGuestOrderNumber(readGuestOrderNumber());

    const orderId = searchParams.get('orderId');
    const failure = searchParams.get('error');
    if (failure || !orderId) {
      setState('error');
      setError(failure ?? '결제 정보가 올바르지 않습니다.');
      return;
    }

    apiClient
      .get<PaymentResult>(`/api/payments/nicepay/result/${encodeURIComponent(orderId)}`)
      .then(({ data }) => {
        setPayment(data);
        setState('success');
      })
      .catch((err) => {
        setState('error');
        setError(getErrorMessage(err, '결제 결과를 불러오지 못했습니다.'));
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

  if (state === 'loading') {
    return <p className="text-sm text-gray-500">결제 결과를 확인하고 있습니다...</p>;
  }

  if (state === 'error') {
    return (
      <div>
        <p className="mb-4 text-red-500">{error}</p>
        <p className="mb-4 text-sm text-gray-500">
          결제가 되지 않았다면 주문은 결제 대기 상태로 남아있어요.{' '}
          {user ? '주문내역' : '비회원 주문조회'}에서 다시 결제하거나 다른 결제수단을 선택할 수
          있어요. 일정 시간 안에 결제하지 않으면 주문이 자동 취소됩니다.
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

export default function PaymentResultPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="page-title mb-6">결제</h1>
      <Suspense fallback={null}>
        <PaymentResult />
      </Suspense>
    </div>
  );
}
