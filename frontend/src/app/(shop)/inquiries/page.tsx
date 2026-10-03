'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { Pagination } from '@/components/pagination';
import { LoginRequired } from '@/components/login-required';

interface Inquiry {
  id: string;
  title: string;
  content: string;
  answer: string | null;
  answeredAt: string | null;
  status: 'PENDING' | 'ANSWERED';
  createdAt: string;
}

interface PaginatedInquiries {
  items: Inquiry[];
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 10;

export default function InquiriesPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadInquiries = (targetPage = page): void => {
    if (!user) {
      return;
    }
    setIsLoading(true);
    apiClient
      .get<PaginatedInquiries>('/api/inquiries', { params: { page: targetPage, limit: PAGE_SIZE } })
      .then((response) => {
        setInquiries(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadInquiries(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, page]);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      await apiClient.post('/api/inquiries', { title, content });
      setTitle('');
      setContent('');
      setPage(1);
      loadInquiries(1);
    } catch (err) {
      setFormError(getErrorMessage(err, '문의 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user) {
    return (
      <LoginRequired description="로그인하면 1:1 문의를 남기고 답변을 받을 수 있어요." />
    );
  }

  return (
    <div>
      <h1 className="page-title mb-2">1:1 문의</h1>
      <p className="mb-6 text-sm text-gray-500">
        궁금한 점을 남겨주시면 확인 후 답변드립니다. 답변이 등록되면 이메일로 안내해드려요.
      </p>

      <form
        onSubmit={handleSubmit}
        className="card mb-8 flex flex-col gap-3"
      >
        <h2 className="text-sm font-bold">문의 작성</h2>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="제목"
          maxLength={100}
          required
          className="field"
        />
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="문의 내용을 입력해주세요"
          rows={4}
          maxLength={2000}
          required
          className="field"
        />
        {formError && <p className="error-text">{formError}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="btn btn-primary self-end"
        >
          {isSubmitting ? '등록 중...' : '문의 등록'}
        </button>
      </form>

      {error && <p className="error-text mb-4">{error}</p>}

      {isLoading ? (
        <p className="empty-state">불러오는 중...</p>
      ) : inquiries.length === 0 ? (
        <p className="empty-state">아직 등록한 문의가 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {inquiries.map((inquiry) => (
            <li key={inquiry.id} className="rounded-xl bg-gray-50 p-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold">{inquiry.title}</h3>
                <span className={`badge shrink-0 ${inquiry.status === 'ANSWERED' ? 'badge-soft' : 'badge-gray'}`}>
                  {inquiry.status === 'ANSWERED' ? '답변완료' : '답변대기'}
                </span>
              </div>
              <p className="mb-2 text-xs text-gray-400">
                {new Date(inquiry.createdAt).toLocaleString('ko-KR')}
              </p>
              <p className="whitespace-pre-wrap text-sm text-gray-700">{inquiry.content}</p>
              {inquiry.answer && (
                <div className="mt-3 rounded-xl bg-white p-4">
                  <p className="mb-1 text-xs font-bold text-brand-600">
                    답변
                    {inquiry.answeredAt &&
                      ` (${new Date(inquiry.answeredAt).toLocaleString('ko-KR')})`}
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-gray-700">{inquiry.answer}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        onChange={setPage}
        totalLabel={`전체 ${total.toLocaleString()}건`}
      />
    </div>
  );
}
