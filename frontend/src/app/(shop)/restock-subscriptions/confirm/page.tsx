'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

type Status = 'confirming' | 'done' | 'error';

function ConfirmRestockSubscription(): JSX.Element {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [status, setStatus] = useState<Status>('confirming');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setError('잘못된 접근입니다. 신청 시 받으신 링크로 다시 접속해주세요.');
      return;
    }
    apiClient
      .post('/api/products/restock-subscriptions/confirm', { token })
      .then(() => setStatus('done'))
      .catch((err) => {
        setStatus('error');
        setError(getErrorMessage(err, '확인에 실패했습니다.'));
      });
  }, [token]);

  return (
    <div className="mx-auto max-w-sm text-center">
      <h1 className="mb-4 text-xl font-bold">재입고 알림 신청 확인</h1>
      {status === 'confirming' && <p className="text-gray-600">확인하는 중입니다...</p>}
      {status === 'done' && (
        <p className="text-brand-700">
          신청이 확인됐어요. 이제부터 재입고되면 알려드릴게요!
        </p>
      )}
      {status === 'error' && <p className="text-red-500">{error}</p>}
      <Link href="/" className="mt-6 inline-block text-sm text-brand-700 underline">
        홈으로 이동
      </Link>
    </div>
  );
}

export default function ConfirmRestockSubscriptionPage(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <ConfirmRestockSubscription />
    </Suspense>
  );
}
