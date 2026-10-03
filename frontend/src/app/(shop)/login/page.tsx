'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import {
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_RULE_TEXT,
  normalizeEmail,
  validateName,
  validatePassword,
} from '@/lib/form-validation';
import { FieldErrorText } from '@/components/field-error-text';
import { useAuthStore } from '@/store/auth-store';

interface AuthResponse {
  user: { id: string; email: string; name: string; role: 'CUSTOMER' | 'ADMIN' };
}

function LoginForm(): JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect');
  const setAuth = useAuthStore((state) => state.setAuth);
  // 비회원 주문/찜하기 등에서 "회원가입하기" 링크로 바로 가입 화면으로 들어올 수 있게
  // 초기 모드를 쿼리스트링(?mode=register)으로도 지정할 수 있습니다.
  const [mode, setMode] = useState<'login' | 'register'>(
    searchParams.get('mode') === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 회원가입 입력 검증 실패는 폼 아래가 아니라 해당 입력칸 바로 아래에 보여줍니다.
  const [fieldError, setFieldError] = useState<{
    field: 'name' | 'password' | 'terms';
    message: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    if (mode === 'register') {
      // 서버(RegisterDto)와 같은 규칙을 먼저 확인해, 어떤 칸을 고쳐야 하는지 바로 보여줍니다.
      const nameError = validateName(name);
      const passwordError = validatePassword(password);
      const validationError = nameError
        ? { field: 'name' as const, message: nameError }
        : passwordError
          ? { field: 'password' as const, message: passwordError }
          : agreedToTerms
            ? null
            : { field: 'terms' as const, message: '이용약관 및 개인정보처리방침에 동의해주세요.' };
      if (validationError) {
        setError(null);
        setFieldError(validationError);
        return;
      }
    }
    setFieldError(null);
    setError(null);
    setIsSubmitting(true);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const normalizedEmail = normalizeEmail(email);
      const payload =
        mode === 'login'
          ? { email: normalizedEmail, password }
          : { email: normalizedEmail, password, name: name.trim(), agreedToTerms };
      const { data } = await apiClient.post<AuthResponse>(path, payload);
      setAuth(data.user);
      // 세션 만료 등으로 로그인 페이지에 강제로 넘어온 경우, 원래 있던 페이지로 되돌려보냅니다.
      router.push(redirectTo || (data.user.role === 'ADMIN' ? '/dashboard' : '/my-page'));
    } catch (err) {
      setError(getErrorMessage(err, '요청을 처리하지 못했습니다. 입력값을 확인해주세요.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-xl font-bold">{mode === 'login' ? '로그인' : '회원가입'}</h1>
      {redirectTo && mode === 'login' && (
        <p className="mb-4 rounded bg-amber-50 px-3 py-2 text-sm text-amber-700">
          로그인이 필요합니다. 계속하려면 다시 로그인해주세요.
        </p>
      )}
      {/* 입력을 고치기 시작하면 이전 칸별 안내 문구는 지웁니다. */}
      <form
        onSubmit={handleSubmit}
        onChange={() => setFieldError(null)}
        className="flex flex-col gap-3"
      >
        {mode === 'register' && (
          <input
            type="text"
            placeholder="이름"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            className="rounded border border-gray-300 px-3 py-2"
            maxLength={NAME_MAX_LENGTH}
            required
          />
        )}
        <FieldErrorText message={fieldError?.field === 'name' ? fieldError.message : null} />
        <input
          type="email"
          placeholder="이메일"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          type="password"
          placeholder="비밀번호"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          className="rounded border border-gray-300 px-3 py-2"
          required
          // 로그인에는 길이 규칙을 걸지 않습니다(정책 도입 전 가입자도 로그인할 수 있어야 함).
          maxLength={mode === 'register' ? PASSWORD_MAX_LENGTH : undefined}
        />
        <FieldErrorText message={fieldError?.field === 'password' ? fieldError.message : null} />
        {mode === 'register' && (
          <p className="-mt-2 text-xs text-gray-500">비밀번호: {PASSWORD_RULE_TEXT}</p>
        )}
        {mode === 'register' && (
          <label className="flex items-start gap-2 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={(event) => setAgreedToTerms(event.target.checked)}
              required
              className="mt-0.5"
            />
            <span>
              <Link href="/terms" target="_blank" className="underline">
                이용약관
              </Link>{' '}
              및{' '}
              <Link href="/privacy" target="_blank" className="underline">
                개인정보처리방침
              </Link>
              에 동의합니다.
            </span>
          </label>
        )}
        <FieldErrorText message={fieldError?.field === 'terms' ? fieldError.message : null} />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
        >
          {isSubmitting ? '처리 중...' : mode === 'login' ? '로그인' : '회원가입'}
        </button>
      </form>
      <div className="mt-4 flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
            setFieldError(null);
          }}
          disabled={isSubmitting}
          className="text-gray-500 underline"
        >
          {mode === 'login' ? '계정이 없으신가요? 회원가입' : '이미 계정이 있으신가요? 로그인'}
        </button>
        {mode === 'login' && (
          <Link href="/forgot-password" className="text-gray-500 underline">
            비밀번호를 잊으셨나요?
          </Link>
        )}
      </div>

      <div className="mt-8 flex flex-col gap-1 border-t border-gray-200 pt-4 text-sm">
        <Link href="/guest-order" className="text-brand-700 underline">
          회원가입 없이 비회원으로 주문하기
        </Link>
        <Link href="/guest-order-lookup" className="text-gray-500 underline">
          비회원 주문 조회
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
