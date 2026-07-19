'use client';

import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { Pagination } from '@/components/pagination';

interface AdminOrderItem {
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
}

interface AdminOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: number;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  items: AdminOrderItem[];
}

interface AdminPayment {
  id: string;
  orderId: string;
  method: string;
  status: string;
  depositorName: string;
  confirmedAt: string | null;
  refundedAt: string | null;
  refundAccount: string | null;
}

// PREPARING -> SHIPPED 전이는 송장 등록과 함께 이뤄져야 해서 별도 버튼으로 분리했습니다.
// 배송 완료/취소도 각각 종결 상태이며, 취소는 사유 입력이 필요해 별도 버튼으로 분리했습니다.
const NEXT_STATUS: Record<string, string | null> = {
  PENDING_PAYMENT: 'PAID',
  PAID: 'PREPARING',
  PREPARING: null,
  SHIPPED: 'DELIVERED',
  DELIVERED: null,
  CANCELED: null,
};

const CANCELABLE_STATUSES = ['PENDING_PAYMENT', 'PAID', 'PREPARING'];

const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: '결제 대기중',
  PAID: '입금 확인됨',
  PREPARING: '배송 준비중',
  SHIPPED: '배송중',
  DELIVERED: '배송완료',
  CANCELED: '취소됨',
};

const STATUS_FILTER_OPTIONS = ['ALL', ...Object.keys(STATUS_LABELS)] as const;
type StatusFilter = (typeof STATUS_FILTER_OPTIONS)[number];

type SortBy = 'paymentConfirmed' | 'newest' | 'oldest' | 'amountDesc' | 'amountAsc';

const SORT_LABELS: Record<SortBy, string> = {
  paymentConfirmed: '입금 확인 순 (기본)',
  newest: '주문 최신순',
  oldest: '주문 오래된순',
  amountDesc: '금액 높은순',
  amountAsc: '금액 낮은순',
};

const PAGE_SIZE = 20;

export default function AdminOrdersPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('paymentConfirmed');
  const [page, setPage] = useState(1);

  const loadData = (): void => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    apiClient
      .get<AdminPayment[]>('/api/admin/payments')
      .then((response) => setPayments(response.data));
  };

  useEffect(loadData, []);

  const findPayment = (orderId: string): AdminPayment | undefined =>
    payments.find((candidate) => candidate.orderId === orderId);

  const handleConfirmPayment = async (paymentId: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/confirm`);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '입금 확인 처리에 실패했습니다.'));
    }
  };

  const handleRefund = async (payment: AdminPayment): Promise<void> => {
    const reason = window.prompt('환불 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    // 카드 결제는 PG(토스)가 결제한 카드로 자동 환불하므로 계좌가 필요 없습니다.
    // 무통장입금은 관리자가 직접 이체해야 해서, 어디로 보냈는지 기록으로 남겨둡니다.
    let refundAccount: string | undefined;
    if (payment.method === 'BANK_TRANSFER') {
      refundAccount = window.prompt('환불(송금)한 계좌를 입력해주세요. (예: 국민은행 123-456 홍길동)') ?? undefined;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${payment.id}/refund`, { reason, refundAccount });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '환불 처리에 실패했습니다.'));
    }
  };

  const handleAdvanceStatus = async (orderId: string, nextStatus: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/status`, { status: nextStatus });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '주문 상태 변경에 실패했습니다.'));
    }
  };

  const handleCancelOrder = async (orderId: string): Promise<void> => {
    const reason = window.prompt('취소 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/cancel`, { reason });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '주문 취소에 실패했습니다.'));
    }
  };

  const handleRegisterShipment = async (orderId: string): Promise<void> => {
    const courier = window.prompt('택배사를 입력해주세요. (예: CJ대한통운)');
    if (!courier) {
      return;
    }
    const trackingNumber = window.prompt('송장번호를 입력해주세요.');
    if (!trackingNumber) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/shipment`, { courier, trackingNumber });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '송장 등록에 실패했습니다.'));
    }
  };

  const filteredOrders = useMemo(() => {
    const byStatus =
      statusFilter === 'ALL' ? orders : orders.filter((order) => order.status === statusFilter);

    const keyword = search.trim().toLowerCase();
    const filtered = !keyword
      ? byStatus
      : byStatus.filter((order) => {
          const depositorName = payments.find((p) => p.orderId === order.id)?.depositorName ?? '';
          return (
            order.orderNumber.toLowerCase().includes(keyword) ||
            order.recipientName.toLowerCase().includes(keyword) ||
            order.recipientPhone.replace(/-/g, '').includes(keyword.replace(/-/g, '')) ||
            depositorName.toLowerCase().includes(keyword)
          );
        });

    const withPaymentTime = (order: AdminOrder): number => {
      const confirmedAt = payments.find((p) => p.orderId === order.id)?.confirmedAt;
      return confirmedAt ? new Date(confirmedAt).getTime() : Number.POSITIVE_INFINITY;
    };

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'amountDesc':
          return b.totalAmount - a.totalAmount;
        case 'amountAsc':
          return a.totalAmount - b.totalAmount;
        case 'paymentConfirmed':
        default: {
          // 입금 확인된 순서대로 처리하는 게 실제 발송 흐름과 맞아서, 결제확인 시각
          // 오름차순으로 정렬합니다. 아직 미확인이면 맨 뒤로 보냅니다.
          const diff = withPaymentTime(a) - withPaymentTime(b);
          return diff !== 0 ? diff : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
      }
    });
  }, [orders, payments, statusFilter, sortBy, search]);

  // 필터/정렬/검색 조건이 바뀌면 이전 페이지 번호가 새 목록 범위를 벗어날 수 있어 1페이지로 되돌립니다.
  useEffect(() => {
    setPage(1);
  }, [statusFilter, sortBy, search]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const pagedOrders = useMemo(
    () => filteredOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredOrders, page],
  );

  // 엑셀은 셀 값이 =, +, -, @ 로 시작하면 수식으로 해석합니다. 받는분 이름/배송지/
  // 입금자명처럼 고객이 직접 입력하는 값에 이런 문자로 시작하는 텍스트를 넣으면, 나중에
  // 관리자가 파일을 열 때 의도치 않은 수식이 실행될 수 있어(CSV/수식 인젝션) 앞에
  // 작은따옴표를 붙여 텍스트로만 취급되게 방어합니다.
  const escapeForExcel = (value: string): string =>
    /^[=+\-@]/.test(value) ? `'${value}` : value;

  // 지금 필터/정렬 조건에 맞는 주문 전체를 내보냅니다(화면 페이지네이션과 무관). 나중에
  // 배송 기록으로 남기거나 포장할 때 인쇄해서 보기 좋도록, 상품 내역을 한 줄로 정리해서 넣습니다.
  const handleExportExcel = (): void => {
    const rows = filteredOrders.map((order) => {
      const payment = findPayment(order.id);
      const itemsText = order.items
        .map((item) => `${item.productName}${item.optionName ? `(${item.optionName})` : ''} x${item.quantity}`)
        .join(', ');
      return {
        주문일자: new Date(order.createdAt).toLocaleString('ko-KR'),
        받는분: escapeForExcel(order.recipientName),
        연락처: escapeForExcel(order.recipientPhone),
        배송지: escapeForExcel(order.shippingAddress),
        상품내역: escapeForExcel(itemsText),
        금액: order.totalAmount,
        상태: STATUS_LABELS[order.status] ?? order.status,
        입금자명: escapeForExcel(payment?.depositorName ?? ''),
        결제확인일시: payment?.confirmedAt ? new Date(payment.confirmedAt).toLocaleString('ko-KR') : '',
        택배사: escapeForExcel(order.courier ?? ''),
        송장번호: escapeForExcel(order.trackingNumber ?? ''),
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '주문목록');
    const today = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `규마토_주문목록_${today}.xlsx`);
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">주문/입금 확인</h1>
      <p className="mb-4 text-sm text-gray-500">
        상태로 걸러 보거나 정렬 기준을 바꿔서, 필요한 주문만 모아볼 수 있습니다.
      </p>

      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="주문번호·받는분·연락처·입금자명으로 검색"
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
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-gray-600">정렬</span>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortBy)}
            className="rounded border border-gray-300 px-3 py-2"
          >
            {(Object.keys(SORT_LABELS) as SortBy[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={handleExportExcel}
          className="ml-auto rounded border border-gray-300 px-3 py-2 text-gray-600 hover:bg-gray-50"
        >
          엑셀로 내보내기
        </button>
      </div>

      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">받는 분</th>
              <th>연락처</th>
              <th>배송지</th>
              <th>금액</th>
              <th>상태 / 시간 정보</th>
              <th>입금/환불</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pagedOrders.map((order) => {
              const payment = findPayment(order.id);
              const nextStatus = NEXT_STATUS[order.status];
              return (
                <tr key={order.id} className="border-b border-gray-100">
                  <td className="py-2">{order.recipientName}</td>
                  <td>{order.recipientPhone}</td>
                  <td>{order.shippingAddress}</td>
                  <td>{order.totalAmount.toLocaleString()}원</td>
                  <td>
                    <p>{STATUS_LABELS[order.status] ?? order.status}</p>
                    {order.status === 'CANCELED' && order.cancelReason && (
                      <p className="text-xs text-gray-400">사유: {order.cancelReason}</p>
                    )}
                    {payment?.confirmedAt && (
                      <p className="text-xs text-gray-400">
                        결제: {new Date(payment.confirmedAt).toLocaleString('ko-KR')}
                      </p>
                    )}
                    {order.shippedAt && (
                      <p className="text-xs text-gray-400">
                        발송: {new Date(order.shippedAt).toLocaleString('ko-KR')}
                        {order.trackingNumber && ` (${order.courier} ${order.trackingNumber})`}
                      </p>
                    )}
                    {order.deliveredAt && (
                      <p className="text-xs text-gray-400">
                        배송완료: {new Date(order.deliveredAt).toLocaleString('ko-KR')}
                      </p>
                    )}
                    {payment?.refundedAt && (
                      <p className="text-xs text-gray-400">
                        환불: {new Date(payment.refundedAt).toLocaleString('ko-KR')}
                        {payment.refundAccount && ` (${payment.refundAccount})`}
                      </p>
                    )}
                  </td>
                  <td>
                    {payment && payment.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleConfirmPayment(payment.id)}
                        className="rounded bg-brand-600 px-3 py-1 text-xs text-white"
                      >
                        입금 확인 ({payment.depositorName})
                      </button>
                    )}
                    {payment && payment.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => handleRefund(payment)}
                        className="rounded border border-red-300 px-3 py-1 text-xs text-red-500"
                      >
                        환불 처리
                      </button>
                    )}
                    {payment && (payment.status === 'REFUNDED' || payment.status === 'CANCELED') && (
                      <span className="text-xs text-gray-400">{payment.status}</span>
                    )}
                    {!payment && <span className="text-xs text-gray-400">-</span>}
                  </td>
                  <td className="flex flex-col items-start gap-1 py-2">
                    {nextStatus && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order.id, nextStatus)}
                        className="text-xs text-brand-700"
                      >
                        {STATUS_LABELS[nextStatus] ?? nextStatus}로 변경
                      </button>
                    )}
                    {order.status === 'PREPARING' && (
                      <button
                        type="button"
                        onClick={() => handleRegisterShipment(order.id)}
                        className="text-xs text-brand-700"
                      >
                        송장 등록(배송 시작)
                      </button>
                    )}
                    {CANCELABLE_STATUSES.includes(order.status) && (
                      <button
                        type="button"
                        onClick={() => handleCancelOrder(order.id)}
                        className="text-xs text-red-500"
                      >
                        주문 취소
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {pagedOrders.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-sm text-gray-500">
                  조건에 맞는 주문이 없습니다.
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
        totalLabel={`전체 ${filteredOrders.length.toLocaleString()}건`}
      />
    </div>
  );
}
