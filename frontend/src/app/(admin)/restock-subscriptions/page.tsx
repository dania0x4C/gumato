'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { Pagination } from '@/components/pagination';

interface AdminRestockSubscription {
  id: string;
  productName: string;
  optionName: string | null;
  contact: string;
  status: 'UNVERIFIED' | 'PENDING' | 'NOTIFIED';
  notified: boolean;
  createdAt: string;
}

interface PaginatedAdminRestockSubscriptions {
  items: AdminRestockSubscription[];
  total: number;
  totalPages: number;
}

const STATUS_LABELS: Record<AdminRestockSubscription['status'], string> = {
  UNVERIFIED: '연락처 인증 대기',
  PENDING: '재입고 대기중',
  NOTIFIED: '알림 발송 완료',
};

const STATUS_FILTER_OPTIONS = ['ALL', ...Object.keys(STATUS_LABELS)] as const;
type StatusFilter = (typeof STATUS_FILTER_OPTIONS)[number];

const PAGE_SIZE = 20;

export default function AdminRestockSubscriptionsPage(): JSX.Element {
  const [subscriptions, setSubscriptions] = useState<AdminRestockSubscription[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const loadSubscriptions = (
    targetPage: number = page,
    targetSearch: string = search,
    targetStatus: StatusFilter = statusFilter,
  ): void => {
    apiClient
      .get<PaginatedAdminRestockSubscriptions>('/api/admin/restock-subscriptions', {
        params: {
          page: targetPage,
          limit: PAGE_SIZE,
          ...(targetStatus !== 'ALL' ? { status: targetStatus } : {}),
          ...(targetSearch ? { search: targetSearch } : {}),
        },
      })
      .then((response) => {
        setSubscriptions(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
      });
  };

  useEffect(() => {
    // 검색어가 바뀌면 1페이지부터 다시 봅니다. 타이핑이 잠시 멈춘 뒤에 검색합니다.
    setPage(1);
    const timer = setTimeout(() => loadSubscriptions(1, search), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    setPage(1);
    loadSubscriptions(1, search, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  useEffect(() => {
    loadSubscriptions(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">재입고 알림 구독 현황</h1>
      <p className="mb-4 text-sm text-gray-500">
        상품이 품절됐을 때 재입고 알림을 신청한 고객 목록입니다. (전체 {total.toLocaleString()}건)
      </p>

      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="상품명으로 검색"
          className="w-64 rounded border border-gray-300 px-3 py-2"
        />
        <label className="flex items-center gap-2">
          <span className="text-gray-600">상태</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="rounded border border-gray-300 px-3 py-2"
          >
            <option value="ALL">전체</option>
            {Object.keys(STATUS_LABELS).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status as AdminRestockSubscription['status']]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">상품</th>
              <th>연락처</th>
              <th>상태</th>
              <th>신청일</th>
            </tr>
          </thead>
          <tbody>
            {subscriptions.map((subscription) => (
              <tr key={subscription.id} className="border-b border-gray-100">
                <td className="max-w-[16rem] truncate py-2">
                  {subscription.productName}
                  {subscription.optionName && (
                    <span className="text-gray-400"> ({subscription.optionName})</span>
                  )}
                </td>
                <td>{subscription.contact}</td>
                <td>{STATUS_LABELS[subscription.status]}</td>
                <td className="whitespace-nowrap text-gray-500">
                  {new Date(subscription.createdAt).toLocaleString('ko-KR')}
                </td>
              </tr>
            ))}
            {subscriptions.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-sm text-gray-500">
                  조건에 맞는 신청 내역이 없습니다.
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
    </div>
  );
}
