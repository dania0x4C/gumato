'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

export default function ForgotPasswordPage(): JSX.Element {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setMessage(null);
    setIsSubmitting(true);
    try {
      const { data } = await apiClient.post<{ message: string }>('/api/auth/forgot-password', {
        email,
      });
      setMessage(data.message);
    } catch (err) {
      setError(getErrorMessage(err, '요청 처리 중 문제가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2 text-xl font-bold">비밀번호 찾기</h1>
      <p className="mb-6 text-sm text-gray-500">
        가입하신 이메일을 입력하시면 비밀번호 재설정 링크를 보내드립니다.
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          type="email"
          placeholder="이메일"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
        >
          {isSubmitting ? '처리 중...' : '재설정 링크 받기'}
        </button>
        {message && <p className="text-sm text-gray-600">{message}</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>
      <Link href="/login" className="mt-4 inline-block text-sm text-gray-500 underline">
        로그인으로 돌아가기
      </Link>
    </div>
  );
}
