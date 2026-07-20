'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { Pagination } from '@/components/pagination';

interface AdminInquiry {
  id: string;
  title: string;
  content: string;
  answer: string | null;
  answeredAt: string | null;
  status: 'PENDING' | 'ANSWERED';
  authorName: string;
  authorEmail: string;
  createdAt: string;
}

interface PaginatedAdminInquiries {
  items: AdminInquiry[];
  total: number;
  totalPages: number;
}

const STATUS_LABELS = { PENDING: '답변대기', ANSWERED: '답변완료' } as const;
const STATUS_FILTER_OPTIONS = ['ALL', 'PENDING', 'ANSWERED'] as const;
type StatusFilter = (typeof STATUS_FILTER_OPTIONS)[number];

const PAGE_SIZE = 20;

export default function AdminInquiriesPage(): JSX.Element {
  const [inquiries, setInquiries] = useState<AdminInquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [error, setError] = useState<string | null>(null);

  const [answerModalInquiry, setAnswerModalInquiry] = useState<AdminInquiry | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);

  const loadInquiries = (targetPage: number = page, targetStatus: StatusFilter = statusFilter): void => {
    apiClient
      .get<PaginatedAdminInquiries>('/api/admin/inquiries', {
        params: {
          page: targetPage,
          limit: PAGE_SIZE,
          ...(targetStatus !== 'ALL' ? { status: targetStatus } : {}),
        },
      })
      .then((response) => {
        setInquiries(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
      });
  };

  useEffect(() => {
    setPage(1);
    loadInquiries(1, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  useEffect(() => {
    loadInquiries(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const openAnswerModal = (inquiry: AdminInquiry): void => {
    setAnswerModalInquiry(inquiry);
    setAnswerText(inquiry.answer ?? '');
    setError(null);
  };

  const closeAnswerModal = (): void => {
    setAnswerModalInquiry(null);
    setIsSubmittingAnswer(false);
  };

  const handleSubmitAnswer = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!answerModalInquiry || isSubmittingAnswer) {
      return;
    }
    setError(null);
    setIsSubmittingAnswer(true);
    try {
      await apiClient.patch(`/api/admin/inquiries/${answerModalInquiry.id}/answer`, {
        answer: answerText,
      });
      loadInquiries();
      closeAnswerModal();
    } catch (err) {
      setError(getErrorMessage(err, '답변 등록에 실패했습니다.'));
      setIsSubmittingAnswer(false);
    }
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">1:1 문의 관리</h1>
      <p className="mb-4 text-sm text-gray-500">
        회원이 남긴 문의에 답변합니다. 답변을 등록하면 작성자에게 이메일로 안내됩니다. (전체{' '}
        {total.toLocaleString()}건)
      </p>

      <div className="mb-4 flex gap-4 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-gray-600">상태</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="rounded border border-gray-300 px-3 py-2"
          >
            <option value="ALL">전체</option>
            <option value="PENDING">답변대기</option>
            <option value="ANSWERED">답변완료</option>
          </select>
        </label>
      </div>

      {error && !answerModalInquiry && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">제목</th>
              <th>작성자</th>
              <th>상태</th>
              <th>작성일</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {inquiries.map((inquiry) => (
              <tr key={inquiry.id} className="border-b border-gray-100 align-top">
                <td className="max-w-[16rem] truncate py-2">{inquiry.title}</td>
                <td className="max-w-[10rem]">
                  <div>{inquiry.authorName}</div>
                  <div className="text-xs text-gray-400">{inquiry.authorEmail}</div>
                </td>
                <td>
                  <span className={inquiry.status === 'ANSWERED' ? 'text-brand-700' : 'text-gray-500'}>
                    {STATUS_LABELS[inquiry.status]}
                  </span>
                </td>
                <td className="whitespace-nowrap text-gray-500">
                  {new Date(inquiry.createdAt).toLocaleDateString('ko-KR')}
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => openAnswerModal(inquiry)}
                    className="text-xs text-brand-700"
                  >
                    {inquiry.status === 'ANSWERED' ? '답변 보기' : '답변하기'}
                  </button>
                </td>
              </tr>
            ))}
            {inquiries.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-sm text-gray-500">
                  조건에 맞는 문의가 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={page}
        totalPages={totalPages}
        onChange={setPage}
        totalLabel={`전체 ${total.toLocaleString()}건`}
      />

      {answerModalInquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded bg-white p-6 shadow-lg">
            <h2 className="mb-1 text-base font-bold">{answerModalInquiry.title}</h2>
            <p className="mb-3 text-xs text-gray-400">
              {answerModalInquiry.authorName} ({answerModalInquiry.authorEmail}) ·{' '}
              {new Date(answerModalInquiry.createdAt).toLocaleString('ko-KR')}
            </p>
            <p className="mb-4 whitespace-pre-wrap rounded bg-gray-50 p-3 text-sm text-gray-700">
              {answerModalInquiry.content}
            </p>
            <form onSubmit={handleSubmitAnswer} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                답변
                <textarea
                  value={answerText}
                  onChange={(event) => setAnswerText(event.target.value)}
                  rows={5}
                  minLength={2}
                  maxLength={2000}
                  required
                  className="rounded border border-gray-300 px-3 py-2 text-sm text-gray-900"
                />
              </label>
              {error && <p className="text-sm text-red-500">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeAnswerModal}
                  className="rounded px-4 py-2 text-sm text-gray-600"
                >
                  닫기
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAnswer}
                  className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
                >
                  {isSubmittingAnswer ? '등록 중...' : '답변 등록'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
