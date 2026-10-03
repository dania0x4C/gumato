'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_TEXT,
  validatePassword,
} from '@/lib/form-validation';

function ResetPasswordForm(): JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    const validationError = validatePassword(newPassword);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const { data } = await apiClient.post<{ message: string }>('/api/auth/reset-password', {
        token,
        newPassword,
      });
      setMessage(data.message);
      setTimeout(() => router.push('/login'), 1500);
    } catch (err) {
      setError(getErrorMessage(err, '비밀번호 재설정에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div>
        <p className="mb-4 text-gray-600">
          잘못된 접근입니다. 비밀번호 찾기를 통해 받은 링크로 다시 접속해주세요.
        </p>
        <Link href="/forgot-password" className="text-brand-700 underline">
          비밀번호 찾기로 이동
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-xl font-bold">비밀번호 재설정</h1>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          type="password"
          placeholder="새 비밀번호"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          className="rounded border border-gray-300 px-3 py-2"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          required
        />
        <p className="-mt-2 text-xs text-gray-500">비밀번호: {PASSWORD_RULE_TEXT}</p>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
        >
          {isSubmitting ? '처리 중...' : '비밀번호 재설정'}
        </button>
        {message && <p className="text-sm text-gray-600">{message} 로그인 화면으로 이동합니다...</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>
    </div>
  );
}

export default function ResetPasswordPage(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
