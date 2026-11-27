'use client';

import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { Pagination } from '@/components/pagination';
import { COURIER_NAMES, getTrackingUrl } from '@/lib/courier-tracking';
import {
  isCaptured,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type Payment,
  type RefundAccountInput,
  type RefundStatus,
} from '@/lib/payments';
import {
  EMPTY_REFUND_ACCOUNT,
  isRefundAccountFilled,
  RefundAccountFields,
} from '@/components/refund-account-fields';

const CUSTOM_COURIER_VALUE = '__CUSTOM__';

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
  deliveryMessage: string | null;
  cancelReason: string | null;
  cancelReasonCategory: string | null;
  courier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  paymentDueAt: string | null;
  paymentHoldAt: string | null;
  paymentHoldReason: string | null;
  items: AdminOrderItem[];
}

type AdminPayment = Payment;

interface PaginatedAdminOrders {
  items: AdminOrder[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// 엑셀 내보내기는 화면 페이지네이션과 무관하게 조건에 맞는 주문 전체를 대상으로 하고,
// 결제 정보(입금자명/결제확인일시)를 한 줄에 함께 표시해야 해서 별도 응답 모양을 씁니다.
interface AdminOrderExportRow extends AdminOrder {
  depositorName: string | null;
  paymentConfirmedAt: string | null;
}

// PREPARING -> SHIPPED 전이는 송장 등록과 함께 이뤄져야 해서 별도 버튼으로 분리했습니다.
// 취소는 사유 입력이 필요해 별도 버튼으로 분리했습니다. 택배사 API 계약 전까지는 배송
// 중/완료 여부를 실시간으로 알 수 없어(관리자가 직접 확인할 방법도 없어), 관리자는
// 발송(송장 등록)까지만 관리합니다. SHIPPED 이후 상태는 더 이상 이 화면에서 다루지 않습니다.
// 결제완료(PAID)는 실제 결제 확인으로만 바뀌므로(서버도 거절) 결제 대기에서 바로 넘기는
// 버튼은 두지 않습니다.
const NEXT_STATUS: Record<string, string | null> = {
  PENDING_PAYMENT: null,
  PAID: 'PREPARING',
  PREPARING: null,
  SHIPPED: null,
  DELIVERED: null,
  CANCELED: null,
  REFUNDED: null,
};

const CANCELABLE_STATUSES = ['PENDING_PAYMENT', 'PAID', 'PREPARING'];

// DELIVERED는 더 이상 어떤 경로로도 새로 설정되지 않지만(배송완료 자동/수동 추적 폐지),
// 예전에 수동으로 배송완료 처리됐던 과거 주문이 남아있을 수 있어 표시용 라벨은 유지합니다.
const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: '결제 대기중',
  PAID: '입금 확인됨',
  PREPARING: '배송 준비중',
  SHIPPED: '발송완료',
  DELIVERED: '배송완료(과거)',
  CANCELED: '취소됨',
  REFUNDED: '환불됨(발송 후)',
};

// 위와 같은 이유로 필터 목록에는 DELIVERED를 넣지 않습니다(더 이상 새로 발생하지 않는
// 상태를 관리자가 걸러볼 필요는 없음 — 과거 건은 '전체'에서 확인 가능).
const STATUS_FILTER_OPTIONS = [
  'ALL',
  ...Object.keys(STATUS_LABELS).filter((status) => status !== 'DELIVERED'),
] as const;
type StatusFilter = (typeof STATUS_FILTER_OPTIONS)[number];

type SortBy = 'paymentConfirmed' | 'newest' | 'oldest' | 'amountDesc' | 'amountAsc';

const SORT_LABELS: Record<SortBy, string> = {
  newest: '주문 최신순 (기본)',
  paymentConfirmed: '입금 확인 순',
  oldest: '주문 오래된순',
  amountDesc: '금액 높은순',
  amountAsc: '금액 낮은순',
};

const PAGE_SIZE = 20;

const REASON_CATEGORY_LABELS: Record<string, string> = {
  CUSTOMER_CHANGE_OF_MIND: '고객 변심',
  OUT_OF_STOCK: '재고 부족',
  WRONG_ITEM_SHIPPED: '오배송',
  DAMAGED_OR_DEFECTIVE: '파손/불량',
  DELIVERY_DELAY: '배송 지연',
  // 입금기한 초과 시 시스템이 자동으로 붙이는 값이라 표시에만 쓰고, 관리자가 직접
  // 고를 선택지(SELECTABLE_REASON_CATEGORIES)에는 넣지 않습니다.
  PAYMENT_TIMEOUT: '입금기한 초과(자동)',
  OTHER: '기타',
};

const SELECTABLE_REASON_CATEGORIES = Object.keys(REASON_CATEGORY_LABELS).filter(
  (key) => key !== 'PAYMENT_TIMEOUT',
);

interface ReasonModalState {
  kind: 'cancel' | 'refund';
  orderId?: string;
  payment?: AdminPayment;
}

export default function AdminOrdersPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [reasonModal, setReasonModal] = useState<ReasonModalState | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonCategory, setReasonCategory] = useState('');
  const [refundAccountInput, setRefundAccountInput] = useState('');
  // 부분 환불 금액입니다. 비워두면 남은 금액 전액을 환불합니다.
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundReceiveAccount, setRefundReceiveAccount] =
    useState<RefundAccountInput>(EMPTY_REFUND_ACCOUNT);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmittingReason, setIsSubmittingReason] = useState(false);
  const [shipmentModalOrderId, setShipmentModalOrderId] = useState<string | null>(null);
  const [shipmentCourier, setShipmentCourier] = useState<string>(COURIER_NAMES[0]);
  const [shipmentCustomCourier, setShipmentCustomCourier] = useState('');
  const [shipmentTrackingNumber, setShipmentTrackingNumber] = useState('');
  const [isSubmittingShipment, setIsSubmittingShipment] = useState(false);
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(new Set());
  const [isBulkConfirming, setIsBulkConfirming] = useState(false);

  // 예전에는 주문/결제를 통째로 불러와 화면에서 걸러내고 잘라냈는데, 주문이 많아지면
  // 매번 전체를 내려받아야 해서 느려집니다. 검색/상태/정렬 조건은 서버로 보내 그 조건에
  // 맞는 한 페이지만 받아오고, 결제 정보도 그 페이지에 보이는 주문들 것만 받아옵니다.
  const loadOrders = (
    targetPage: number = page,
    targetSearch: string = search,
    targetStatus: StatusFilter = statusFilter,
    targetSortBy: SortBy = sortBy,
  ): void => {
    apiClient
      .get<PaginatedAdminOrders>('/api/admin/orders', {
        params: {
          page: targetPage,
          limit: PAGE_SIZE,
          sortBy: targetSortBy,
          ...(targetStatus !== 'ALL' ? { status: targetStatus } : {}),
          ...(targetSearch ? { search: targetSearch } : {}),
        },
      })
      .then((response) => {
        setOrders(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
        // 목록이 통째로 바뀌는데(페이지/필터/검색 이동) 선택 상태만 남아있으면, 화면에
        // 안 보이는 이전 페이지의 결제 id가 계속 선택된 채로 남는 문제가 있습니다.
        setSelectedPaymentIds(new Set());

        const orderIds = response.data.items.map((order) => order.id);
        if (orderIds.length === 0) {
          setPayments([]);
          return;
        }
        apiClient
          .get<AdminPayment[]>('/api/admin/payments', { params: { orderIds: orderIds.join(',') } })
          .then((paymentsResponse) => setPayments(paymentsResponse.data));
      });
  };

  useEffect(() => {
    // 검색어가 바뀌면 1페이지부터 다시 봅니다. 입력할 때마다 바로 요청하지 않고,
    // 타이핑이 잠시 멈춘 뒤에 검색합니다.
    setPage(1);
    const timer = setTimeout(() => loadOrders(1, search), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    setPage(1);
    loadOrders(1, search, statusFilter, sortBy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, sortBy]);

  useEffect(() => {
    loadOrders(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const findPayment = (orderId: string): AdminPayment | undefined =>
    payments.find((candidate) => candidate.orderId === orderId);

  const handleConfirmPayment = async (paymentId: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/confirm`);
      loadOrders();
    } catch (err) {
      setError(getErrorMessage(err, '입금 확인 처리에 실패했습니다.'));
    }
  };

  const handleRejectRefundRequest = async (paymentId: string): Promise<void> => {
    const adminNote = window.prompt('반려 사유를 입력해주세요 (선택, 고객에게는 별도 안내되지 않습니다).') ?? undefined;
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/reject-refund-request`, { adminNote });
      loadOrders();
    } catch (err) {
      setError(getErrorMessage(err, '환불 요청 반려에 실패했습니다.'));
    }
  };

  // 무통장입금이면서 아직 입금대기 상태이고 입금기한이 남은 결제만 입금확인 대상입니다.
  // 카드 등 다른 결제수단은 관리자가 육안으로 확인하는 방식이 아니고, 기한이 지난 주문은
  // 서버가 확인을 거절하므로(자동취소 스케줄러가 돌기 전이라도) 버튼 자체를 보여주지 않습니다.
  const isPaymentExpired = (order: AdminOrder): boolean =>
    !!order.paymentDueAt && new Date(order.paymentDueAt).getTime() < Date.now();
  const isConfirmable = (order: AdminOrder, payment: AdminPayment | undefined): payment is AdminPayment =>
    !!payment &&
    payment.status === 'PENDING' &&
    payment.method === 'BANK_TRANSFER' &&
    !isPaymentExpired(order);

  const bulkConfirmablePaymentIds = orders
    .map((order) => ({ order, payment: findPayment(order.id) }))
    .filter(({ order, payment }) => isConfirmable(order, payment))
    .map(({ payment }) => (payment as AdminPayment).id);

  const toggleSelectAll = (): void => {
    setSelectedPaymentIds((current) =>
      current.size === bulkConfirmablePaymentIds.length
        ? new Set()
        : new Set(bulkConfirmablePaymentIds),
    );
  };

  const toggleSelectOne = (paymentId: string): void => {
    setSelectedPaymentIds((current) => {
      const next = new Set(current);
      if (next.has(paymentId)) {
        next.delete(paymentId);
      } else {
        next.add(paymentId);
      }
      return next;
    });
  };

  const handleBulkConfirm = async (): Promise<void> => {
    if (selectedPaymentIds.size === 0 || isBulkConfirming) {
      return;
    }
    if (!window.confirm(`선택한 ${selectedPaymentIds.size}건을 입금확인 처리하시겠습니까?`)) {
      return;
    }
    setError(null);
    setIsBulkConfirming(true);
    try {
      const { data } = await apiClient.patch<{
        confirmed: string[];
        failed: { paymentId: string; reason: string }[];
      }>('/api/admin/payments/bulk-confirm', { paymentIds: Array.from(selectedPaymentIds) });
      loadOrders();
      if (data.failed.length > 0) {
        setError(
          `${data.confirmed.length}건 확인 완료, ${data.failed.length}건 실패: ${data.failed
            .map((failure) => failure.reason)
            .join(', ')}`,
        );
      }
    } catch (err) {
      setError(getErrorMessage(err, '일괄 입금확인 처리에 실패했습니다.'));
    } finally {
      setIsBulkConfirming(false);
    }
  };

  const openReasonModal = (state: ReasonModalState): void => {
    setReasonModal(state);
    setReasonText('');
    setReasonCategory('');
    setRefundAccountInput('');
    setRefundAmountInput('');
    setRefundReceiveAccount(EMPTY_REFUND_ACCOUNT);
    setNotice(null);
  };

  // 모달이 다루는 결제입니다. 취소 모달은 주문으로 결제를 찾습니다(결제 완료 주문 취소 = 환불).
  const modalPayment = reasonModal
    ? (reasonModal.payment ?? (reasonModal.orderId ? findPayment(reasonModal.orderId) : undefined))
    : undefined;
  // 가상계좌로 돈을 받은 주문을 환불할 때는 돌려보낼 계좌가 필요합니다. 고객이 환불 요청 때
  // 계좌를 남겼으면 그 계좌를 쓰고, 관리자가 다른 계좌를 입력하면 그 계좌를 씁니다.
  const needsRefundReceiveAccount =
    !!modalPayment && isCaptured(modalPayment) && modalPayment.method === 'VIRTUAL_ACCOUNT';
  const hasRequestedRefundAccount = !!modalPayment?.refundRequestAccountMasked;

  const describeRefundStatus = (status: RefundStatus | undefined): string | null => {
    if (status === 'PENDING') {
      return '결제사 응답을 기다리고 있어요. 몇 분 안에 자동으로 환불 완료로 바뀝니다.';
    }
    if (status === 'MANUAL') {
      return '무통장입금 주문이라 직접 이체가 필요합니다.';
    }
    return null;
  };

  const closeReasonModal = (): void => {
    setReasonModal(null);
    setIsSubmittingReason(false);
  };

  const handleSubmitReason = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!reasonModal || isSubmittingReason) {
      return;
    }
    setIsSubmittingReason(true);
    setError(null);
    const receiveAccount =
      needsRefundReceiveAccount && isRefundAccountFilled(refundReceiveAccount)
        ? refundReceiveAccount
        : undefined;
    if (needsRefundReceiveAccount && !receiveAccount && !hasRequestedRefundAccount) {
      setError('가상계좌 결제는 환불받을 계좌를 입력해야 합니다.');
      setIsSubmittingReason(false);
      return;
    }
    // 수동 무통장입금은 관리자가 직접 이체해야 해서, 어디로 보냈는지 기록으로 남겨둡니다.
    const manualRefundAccount =
      modalPayment?.method === 'BANK_TRANSFER' ? refundAccountInput || undefined : undefined;
    try {
      let refundStatus: RefundStatus | undefined;
      if (reasonModal.kind === 'cancel' && reasonModal.orderId) {
        const { data } = await apiClient.patch<{ refundStatus: RefundStatus }>(
          `/api/admin/orders/${reasonModal.orderId}/cancel`,
          {
            reason: reasonText,
            reasonCategory,
            refundReceiveAccount: receiveAccount,
            refundAccount: manualRefundAccount,
          },
        );
        refundStatus = data.refundStatus;
      } else if (reasonModal.kind === 'refund' && reasonModal.payment) {
        // 카드 결제는 결제한 카드로 자동 환불되어 계좌가 필요 없습니다.
        const amount = refundAmountInput.trim() ? Number(refundAmountInput) : undefined;
        const { data } = await apiClient.patch<{ refundStatus: RefundStatus }>(
          `/api/admin/payments/${reasonModal.payment.id}/refund`,
          {
            reason: reasonText,
            reasonCategory,
            amount,
            refundReceiveAccount: receiveAccount,
            refundAccount: manualRefundAccount,
          },
        );
        refundStatus = data.refundStatus;
      }
      setNotice(describeRefundStatus(refundStatus));
      loadOrders();
      closeReasonModal();
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          reasonModal.kind === 'cancel' ? '주문 취소에 실패했습니다.' : '환불 처리에 실패했습니다.',
        ),
      );
      setIsSubmittingReason(false);
    }
  };

  const handleAdvanceStatus = async (orderId: string, nextStatus: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/orders/${orderId}/status`, { status: nextStatus });
      loadOrders();
    } catch (err) {
      setError(getErrorMessage(err, '주문 상태 변경에 실패했습니다.'));
    }
  };

  // 등록(PREPARING, 값 없음)과 정정(SHIPPED, 기존 값 있음) 모두 이 모달을 함께 씁니다.
  // 기존 값이 있으면 미리 채워서, 오탈자만 살짝 고치면 되도록 합니다.
  const openShipmentModal = (
    orderId: string,
    existing?: { courier: string | null; trackingNumber: string | null },
  ): void => {
    setShipmentModalOrderId(orderId);
    if (existing?.courier && (COURIER_NAMES as readonly string[]).includes(existing.courier)) {
      setShipmentCourier(existing.courier);
      setShipmentCustomCourier('');
    } else if (existing?.courier) {
      setShipmentCourier(CUSTOM_COURIER_VALUE);
      setShipmentCustomCourier(existing.courier);
    } else {
      setShipmentCourier(COURIER_NAMES[0]);
      setShipmentCustomCourier('');
    }
    setShipmentTrackingNumber(existing?.trackingNumber ?? '');
    setError(null);
  };

  const closeShipmentModal = (): void => {
    setShipmentModalOrderId(null);
    setIsSubmittingShipment(false);
  };

  // 예전엔 택배사명을 자유 입력받아서, 오탈자 하나로 고객에게 보여줄 조회 링크를 만들 수
  // 없었습니다. 자주 쓰는 택배사는 드롭다운으로 골라 정확한 이름을 저장하고, 목록에
  // 없는 곳만 직접 입력을 허용합니다.
  const handleSubmitShipment = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!shipmentModalOrderId || isSubmittingShipment) {
      return;
    }
    const courier =
      shipmentCourier === CUSTOM_COURIER_VALUE ? shipmentCustomCourier.trim() : shipmentCourier;
    if (!courier || !shipmentTrackingNumber.trim()) {
      // required 속성이 공백만 입력된 경우는 걸러주지 못해서(빈 문자열이 아니라서
      // 브라우저 기본 검증을 통과함), 여기서 한 번 더 막고 이유를 알려줍니다 —
      // 예전에는 이 경우 아무 반응 없이 조용히 무시돼 관리자가 왜 안 되는지 알 수 없었습니다.
      setError('택배사와 송장번호를 모두 입력해주세요.');
      return;
    }
    setError(null);
    setIsSubmittingShipment(true);
    try {
      await apiClient.patch(`/api/admin/orders/${shipmentModalOrderId}/shipment`, {
        courier,
        trackingNumber: shipmentTrackingNumber.trim(),
      });
      loadOrders();
      closeShipmentModal();
    } catch (err) {
      setError(getErrorMessage(err, '송장 등록에 실패했습니다.'));
      setIsSubmittingShipment(false);
    }
  };

  // 엑셀은 셀 값이 =, +, -, @ 로 시작하면 수식으로 해석합니다. 받는분 이름/배송지/
  // 입금자명처럼 고객이 직접 입력하는 값에 이런 문자로 시작하는 텍스트를 넣으면, 나중에
  // 관리자가 파일을 열 때 의도치 않은 수식이 실행될 수 있어(CSV/수식 인젝션) 앞에
  // 작은따옴표를 붙여 텍스트로만 취급되게 방어합니다.
  const escapeForExcel = (value: string): string =>
    /^[=+\-@]/.test(value) ? `'${value}` : value;

  // 지금 필터/정렬 조건에 맞는 주문 전체를 내보냅니다(화면 페이지네이션과 무관). 나중에
  // 배송 기록으로 남기거나 포장할 때 인쇄해서 보기 좋도록, 상품 내역을 한 줄로 정리해서 넣습니다.
  // 목록 조회는 화면 페이지 단위로만 서버에서 받아오므로, 내보내기는 조건에 맞는 전체를
  // 한 번에 내려주는 별도 API를 호출합니다.
  const handleExportExcel = async (): Promise<void> => {
    if (isExporting) {
      return;
    }
    setError(null);
    setIsExporting(true);
    try {
      const { data: exportOrders } = await apiClient.get<AdminOrderExportRow[]>(
        '/api/admin/orders/export',
        {
          params: {
            sortBy,
            ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
            ...(search ? { search } : {}),
          },
        },
      );

      const rows = exportOrders.map((order) => {
        const itemsText = order.items
          .map(
            (item) => `${item.productName}${item.optionName ? `(${item.optionName})` : ''} x${item.quantity}`,
          )
          .join(', ');
        return {
          주문일자: new Date(order.createdAt).toLocaleString('ko-KR'),
          받는분: escapeForExcel(order.recipientName),
          연락처: escapeForExcel(order.recipientPhone),
          배송지: escapeForExcel(order.shippingAddress),
          배송메시지: escapeForExcel(order.deliveryMessage ?? ''),
          상품내역: escapeForExcel(itemsText),
          금액: order.totalAmount,
          상태: STATUS_LABELS[order.status] ?? order.status,
          입금자명: escapeForExcel(order.depositorName ?? ''),
          결제확인일시: order.paymentConfirmedAt
            ? new Date(order.paymentConfirmedAt).toLocaleString('ko-KR')
            : '',
          택배사: escapeForExcel(order.courier ?? ''),
          송장번호: escapeForExcel(order.trackingNumber ?? ''),
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, '주문목록');
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `규마토_주문목록_${today}.xlsx`);
    } catch (err) {
      setError(getErrorMessage(err, '엑셀 내보내기에 실패했습니다.'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div>
      <h1 className="page-title mb-2">주문/입금 확인</h1>
      <p className="mb-4 text-sm text-gray-500">
        상태로 걸러 보거나 정렬 기준을 바꿔서, 필요한 주문만 모아볼 수 있습니다.
      </p>

      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="주문번호·받는분·연락처·입금자명으로 검색"
          className="field w-64"
        />
        <label className="flex items-center gap-2">
          <span className="text-gray-600">상태</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="field"
          >
            <option value="ALL">전체</option>
            {STATUS_FILTER_OPTIONS.filter((status) => status !== 'ALL').map((status) => (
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
            className="field"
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
          onClick={() => void handleExportExcel()}
          disabled={isExporting}
          className="btn btn-secondary ml-auto"
        >
          {isExporting ? '내보내는 중...' : '엑셀로 내보내기'}
        </button>
      </div>

      {selectedPaymentIds.size > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
          <span>{selectedPaymentIds.size}건 선택됨</span>
          <button
            type="button"
            onClick={() => void handleBulkConfirm()}
            disabled={isBulkConfirming}
            className="btn btn-primary btn-md"
          >
            {isBulkConfirming ? '처리 중...' : '선택 항목 입금확인'}
          </button>
          <button
            type="button"
            onClick={() => setSelectedPaymentIds(new Set())}
            className="text-gray-500"
          >
            선택 해제
          </button>
        </div>
      )}

      {error && <p className="error-text mb-4">{error}</p>}
      {notice && <p className="notice-warn mb-4">{notice}</p>}

      <div className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">
                {bulkConfirmablePaymentIds.length > 0 && (
                  <input
                    type="checkbox"
                    checked={selectedPaymentIds.size === bulkConfirmablePaymentIds.length}
                    onChange={toggleSelectAll}
                    aria-label="입금대기 결제 전체 선택"
                  />
                )}
              </th>
              <th>받는 분</th>
              <th>연락처</th>
              <th>배송지</th>
              <th>금액</th>
              <th>상태 / 시간 정보</th>
              <th>입금/환불</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const payment = findPayment(order.id);
              const nextStatus = NEXT_STATUS[order.status];
              const trackingUrl =
                order.courier && order.trackingNumber
                  ? getTrackingUrl(order.courier, order.trackingNumber)
                  : null;
              const isBulkConfirmable = isConfirmable(order, payment);
              return (
                <tr key={order.id} className="border-b border-gray-100">
                  <td className="py-2">
                    {isBulkConfirmable && (
                      <input
                        type="checkbox"
                        checked={selectedPaymentIds.has(payment.id)}
                        onChange={() => toggleSelectOne(payment.id)}
                        aria-label={`${order.recipientName} 주문 입금확인 선택`}
                      />
                    )}
                  </td>
                  <td className="py-2">{order.recipientName}</td>
                  <td>{order.recipientPhone}</td>
                  <td>
                    <p>{order.shippingAddress}</p>
                    {order.deliveryMessage && (
                      <p className="text-xs text-brand-700">배송 메시지: {order.deliveryMessage}</p>
                    )}
                  </td>
                  <td>{order.totalAmount.toLocaleString()}원</td>
                  <td>
                    <p>{STATUS_LABELS[order.status] ?? order.status}</p>
                    {order.paymentHoldAt && (
                      <p className="error-text font-semibold">
                        결제 보류 — 발송 금지 ({order.paymentHoldReason ?? '결제 재확인 필요'})
                      </p>
                    )}
                    {payment?.providerRefundStatus &&
                      ['FAILED', 'PARTIAL_FAILED'].includes(payment.providerRefundStatus) && (
                        <p className="error-text font-semibold">
                          가상계좌 환불 입금 실패 — 나이스페이 가맹점 관리자 화면에서 확인 필요
                        </p>
                      )}
                    {order.status === 'CANCELED' && order.cancelReason && (
                      <p className="text-xs text-gray-400">
                        사유:{' '}
                        {order.cancelReasonCategory &&
                          `[${REASON_CATEGORY_LABELS[order.cancelReasonCategory] ?? order.cancelReasonCategory}] `}
                        {order.cancelReason}
                      </p>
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
                        {trackingUrl && (
                          <>
                            {' · '}
                            <a
                              href={trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link"
                            >
                              배송조회
                            </a>
                          </>
                        )}
                      </p>
                    )}
                    {payment?.refundedAt && (
                      <p className="text-xs text-gray-400">
                        환불: {new Date(payment.refundedAt).toLocaleString('ko-KR')}
                        {payment.refundAccount && ` (${payment.refundAccount})`}
                      </p>
                    )}
                    {payment?.refundRequestAccountMasked && payment.refundRequestedAt && (
                      <p className="text-xs text-gray-400">
                        고객 환불계좌: {payment.refundRequestAccountMasked}
                      </p>
                    )}
                    {payment?.refundRequestedAt && (
                      <p className="error-text font-medium">
                        고객 환불 요청 (
                        {REASON_CATEGORY_LABELS[payment.refundRequestReasonCategory ?? ''] ??
                          payment.refundRequestReasonCategory}
                        ) — {payment.refundRequestReason}
                      </p>
                    )}
                  </td>
                  <td>
                    {payment && (
                      <p className="text-xs text-gray-500">
                        {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method} ·{' '}
                        {PAYMENT_STATUS_LABELS[payment.status] ?? payment.status}
                      </p>
                    )}
                    {isBulkConfirmable && (
                      <button
                        type="button"
                        onClick={() => handleConfirmPayment(payment.id)}
                        className="btn btn-primary btn-sm"
                      >
                        입금 확인 ({payment.depositorName})
                      </button>
                    )}
                    {payment?.status === 'PENDING' && payment.virtualAccount && (
                      <p className="text-xs text-gray-400">
                        입금 대기: {payment.virtualAccount.bankName}{' '}
                        {payment.virtualAccount.accountNumber}
                        {payment.virtualAccount.dueAt &&
                          ` (~${new Date(payment.virtualAccount.dueAt).toLocaleString('ko-KR')})`}
                      </p>
                    )}
                    {payment?.status === 'PENDING' &&
                      payment.method === 'BANK_TRANSFER' &&
                      order.status === 'PENDING_PAYMENT' &&
                      isPaymentExpired(order) && (
                        <span className="text-xs text-gray-400">입금기한 만료</span>
                      )}
                    {payment && payment.refundedAmount > 0 && (
                      <p className="text-xs text-gray-500">
                        환불 {payment.refundedAmount.toLocaleString()}원 / 남은 금액{' '}
                        {payment.refundableAmount.toLocaleString()}원
                      </p>
                    )}
                    {payment?.cancellations?.map((cancellation) => (
                      <p
                        key={cancellation.id}
                        className={`text-[11px] ${cancellation.status === 'FAILED' ? 'text-red-500' : 'text-gray-400'}`}
                      >
                        {cancellation.status === 'DONE'
                          ? '환불'
                          : cancellation.status === 'FAILED'
                            ? '환불 실패'
                            : '환불 확인 중'}{' '}
                        {cancellation.amount.toLocaleString()}원
                        {cancellation.refundAccountMasked && ` → ${cancellation.refundAccountMasked}`}
                        {cancellation.failureMessage && ` (${cancellation.failureMessage})`}
                      </p>
                    ))}
                    {payment && isCaptured(payment) && (
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() => openReasonModal({ kind: 'refund', payment })}
                          className="btn btn-danger btn-sm"
                        >
                          환불 처리
                        </button>
                        {payment.refundRequestedAt && (
                          <button
                            type="button"
                            onClick={() => handleRejectRefundRequest(payment.id)}
                            className="text-xs text-gray-500 underline"
                          >
                            환불 요청 반려
                          </button>
                        )}
                      </div>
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
                        onClick={() => openShipmentModal(order.id)}
                        className="text-xs text-brand-700"
                      >
                        송장 등록(배송 시작)
                      </button>
                    )}
                    {order.status === 'SHIPPED' && (
                      <button
                        type="button"
                        onClick={() =>
                          openShipmentModal(order.id, {
                            courier: order.courier,
                            trackingNumber: order.trackingNumber,
                          })
                        }
                        className="text-xs text-brand-700"
                      >
                        송장 정보 수정
                      </button>
                    )}
                    {CANCELABLE_STATUSES.includes(order.status) && (
                      <button
                        type="button"
                        onClick={() => openReasonModal({ kind: 'cancel', orderId: order.id })}
                        className="text-xs text-red-500"
                      >
                        주문 취소
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {orders.length === 0 && (
              <tr>
                <td colSpan={8} className="py-4 text-sm text-gray-500">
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
        totalLabel={`전체 ${total.toLocaleString()}건`}
      />

      {reasonModal && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-4 text-base font-bold">
              {reasonModal.kind === 'cancel' ? '주문 취소' : '환불 처리'}
            </h2>
            <form onSubmit={handleSubmitReason} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                사유 분류
                <select
                  value={reasonCategory}
                  onChange={(event) => setReasonCategory(event.target.value)}
                  className="field"
                  required
                >
                  <option value="" disabled>
                    선택해주세요
                  </option>
                  {SELECTABLE_REASON_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {REASON_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                상세 사유
                <textarea
                  value={reasonText}
                  onChange={(event) => setReasonText(event.target.value)}
                  rows={3}
                  className="field"
                  required
                  minLength={2}
                />
              </label>
              {modalPayment && isCaptured(modalPayment) && (
                <p className="rounded bg-gray-50 p-2 text-xs text-gray-600">
                  {modalPayment.method === 'CARD'
                    ? '결제한 카드로 자동 환불됩니다.'
                    : modalPayment.method === 'VIRTUAL_ACCOUNT'
                      ? '아래 계좌로 자동 환불됩니다(영업일 기준 2일 내 입금).'
                      : '무통장입금 주문은 직접 이체한 뒤 기록해주세요.'}{' '}
                  {reasonModal.kind === 'cancel' && '주문 취소와 함께 남은 금액 전액이 환불됩니다.'}
                </p>
              )}
              {reasonModal.kind === 'refund' && reasonModal.payment && (
                <label className="flex flex-col gap-1 text-xs text-gray-500">
                  환불 금액 (비우면 남은 금액 전액{' '}
                  {reasonModal.payment.refundableAmount.toLocaleString()}원)
                  <input
                    type="number"
                    min={1}
                    max={reasonModal.payment.refundableAmount}
                    value={refundAmountInput}
                    onChange={(event) => setRefundAmountInput(event.target.value)}
                    placeholder="일부 상품만 환불할 때 입력"
                    className="field"
                  />
                </label>
              )}
              {needsRefundReceiveAccount && (
                <div className="flex flex-col gap-1">
                  {hasRequestedRefundAccount && (
                    <p className="text-xs text-gray-500">
                      고객이 입력한 계좌({modalPayment?.refundRequestAccountMasked})로 환불합니다.
                      다른 계좌로 보내려면 아래에 입력하세요.
                    </p>
                  )}
                  <RefundAccountFields
                    value={refundReceiveAccount}
                    onChange={setRefundReceiveAccount}
                    required={!hasRequestedRefundAccount}
                  />
                </div>
              )}
              {modalPayment?.method === 'BANK_TRANSFER' && isCaptured(modalPayment) && (
                <label className="flex flex-col gap-1 text-xs text-gray-500">
                  환불(송금)한 계좌 (선택)
                  <input
                    type="text"
                    value={refundAccountInput}
                    onChange={(event) => setRefundAccountInput(event.target.value)}
                    placeholder="예: 국민은행 123-456 홍길동"
                    className="field"
                  />
                </label>
              )}
              {error && <p className="error-text">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeReasonModal}
                  className="btn btn-secondary btn-md"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReason}
                  className="btn btn-primary btn-md"
                >
                  {isSubmittingReason ? '처리 중...' : '확인'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {shipmentModalOrderId && (
        <div className="overlay">
          <div className="modal-panel max-w-sm">
            <h2 className="mb-4 text-base font-bold">
              {orders.find((order) => order.id === shipmentModalOrderId)?.status === 'SHIPPED'
                ? '송장 정보 수정'
                : '송장 등록'}
            </h2>
            <form onSubmit={handleSubmitShipment} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                택배사
                <select
                  value={shipmentCourier}
                  onChange={(event) => setShipmentCourier(event.target.value)}
                  className="field"
                >
                  {COURIER_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value={CUSTOM_COURIER_VALUE}>직접 입력</option>
                </select>
              </label>
              {shipmentCourier === CUSTOM_COURIER_VALUE && (
                <input
                  type="text"
                  value={shipmentCustomCourier}
                  onChange={(event) => setShipmentCustomCourier(event.target.value)}
                  placeholder="택배사명을 입력해주세요"
                  className="field"
                  required
                />
              )}
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                송장번호
                <input
                  type="text"
                  value={shipmentTrackingNumber}
                  onChange={(event) => setShipmentTrackingNumber(event.target.value)}
                  className="field"
                  required
                />
              </label>
              {error && <p className="error-text">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeShipmentModal}
                  className="btn btn-secondary btn-md"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingShipment}
                  className="btn btn-primary btn-md"
                >
                  {isSubmittingShipment ? '등록 중...' : '등록'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
