'use client';

import { useEffect, useState } from 'react';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

interface AdminOrder {
  id: string;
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
}

interface AdminPayment {
  id: string;
  orderId: string;
  status: string;
  depositorName: string;
  confirmedAt: string | null;
  refundedAt: string | null;
}

const COLUMNS: { status: string; label: string }[] = [
  { status: 'PENDING_PAYMENT', label: '결제 대기중' },
  { status: 'PAID', label: '입금 확인됨' },
  { status: 'PREPARING', label: '배송 준비중' },
  { status: 'SHIPPED', label: '배송중' },
  { status: 'DELIVERED', label: '배송완료' },
];

export default function AdminOrdersPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showCanceled, setShowCanceled] = useState(false);

  const loadData = (): void => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    apiClient
      .get<AdminPayment[]>('/api/admin/payments')
      .then((response) => setPayments(response.data));
  };

  useEffect(loadData, []);

  const findPayment = (orderId: string): AdminPayment | undefined =>
    payments.find((candidate) => candidate.orderId === orderId);

  const ordersByStatus = (status: string): AdminOrder[] =>
    orders
      .filter((order) => order.status === status)
      .sort((a, b) => {
        // 입금 확인된 순서대로 처리하는 게 실제 발송 흐름과 맞아서, 결제확인 시각
        // 오름차순으로 정렬합니다. 아직 미확인이면 맨 뒤로 보냅니다.
        const aConfirmed = findPayment(a.id)?.confirmedAt;
        const bConfirmed = findPayment(b.id)?.confirmedAt;
        const aTime = aConfirmed ? new Date(aConfirmed).getTime() : Number.POSITIVE_INFINITY;
        const bTime = bConfirmed ? new Date(bConfirmed).getTime() : Number.POSITIVE_INFINITY;
        if (aTime !== bTime) {
          return aTime - bTime;
        }
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

  const canceledOrders = orders.filter((order) => order.status === 'CANCELED');

  const handleConfirmPayment = async (paymentId: string): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/confirm`);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '입금 확인 처리에 실패했습니다.'));
    }
  };

  const handleRefund = async (paymentId: string): Promise<void> => {
    const reason = window.prompt('환불 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/payments/${paymentId}/refund`, { reason });
      loadData();
    } catch (err) {
      setError(getErrorMessage(err, '환불 처리에 실패했습니다.'));
    }
  };

  const handleDragEnd = async (result: DropResult): Promise<void> => {
    const { source, destination, draggableId: orderId } = result;
    if (!destination || destination.droppableId === source.droppableId) {
      return;
    }
    const newStatus = destination.droppableId;
    setError(null);

    try {
      if (newStatus === 'SHIPPED') {
        const courier = window.prompt('택배사를 입력해주세요. (예: CJ대한통운)');
        if (!courier) {
          return;
        }
        const trackingNumber = window.prompt('송장번호를 입력해주세요.');
        if (!trackingNumber) {
          return;
        }
        await apiClient.patch(`/api/admin/orders/${orderId}/shipment`, { courier, trackingNumber });
      } else if (newStatus === 'CANCELED') {
        const reason = window.prompt('취소 사유를 입력해주세요.');
        if (!reason) {
          return;
        }
        await apiClient.patch(`/api/admin/orders/${orderId}/cancel`, { reason });
      } else {
        await apiClient.patch(`/api/admin/orders/${orderId}/status`, { status: newStatus });
      }
    } catch (err) {
      setError(getErrorMessage(err, '주문 상태 변경에 실패했습니다.'));
    } finally {
      // 성공/실패 여부와 무관하게 실제 서버 상태로 다시 맞춥니다. 실패했다면 카드가
      // 원래 칸으로 되돌아가는 효과도 자연스럽게 함께 됩니다.
      loadData();
    }
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">주문/입금 확인</h1>
      <p className="mb-6 text-sm text-gray-500">
        카드를 다른 칸으로 끌어다 놓으면 상태가 바뀝니다. 각 칸 안에서는 입금 확인된 순서대로
        정렬되어, 위에서부터 처리하면 됩니다.
      </p>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <DragDropContext onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-2">
          {COLUMNS.map((column) => (
            <Droppable key={column.status} droppableId={column.status}>
              {(provided) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className="w-72 shrink-0 rounded-lg border border-gray-200 bg-gray-50 p-2"
                >
                  <p className="mb-2 px-1 text-sm font-bold text-gray-600">
                    {column.label} ({ordersByStatus(column.status).length})
                  </p>
                  <div className="flex min-h-[40px] flex-col gap-2">
                    {ordersByStatus(column.status).map((order, index) => (
                      <Draggable key={order.id} draggableId={order.id} index={index}>
                        {(dragProvided, dragSnapshot) => (
                          <div
                            ref={dragProvided.innerRef}
                            {...dragProvided.draggableProps}
                            {...dragProvided.dragHandleProps}
                            className={`rounded border border-gray-200 bg-white p-3 text-sm shadow-sm ${
                              dragSnapshot.isDragging ? 'ring-2 ring-brand-400' : ''
                            }`}
                          >
                            <OrderCard
                              order={order}
                              payment={findPayment(order.id)}
                              onConfirmPayment={handleConfirmPayment}
                              onRefund={handleRefund}
                            />
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                </div>
              )}
            </Droppable>
          ))}

          {/* 취소는 되돌릴 수 있는 흐름이 아니라 별도 칸으로 두되, 평소엔 접어둡니다. */}
          <Droppable droppableId="CANCELED">
            {(provided) => (
              <div
                ref={provided.innerRef}
                {...provided.droppableProps}
                className="w-72 shrink-0 rounded-lg border border-red-200 bg-red-50 p-2"
              >
                <button
                  type="button"
                  onClick={() => setShowCanceled((current) => !current)}
                  className="mb-2 w-full px-1 text-left text-sm font-bold text-red-600"
                >
                  취소됨 ({canceledOrders.length}) {showCanceled ? '▲' : '▼'}
                </button>
                <div className="flex min-h-[20px] flex-col gap-2">
                  {showCanceled &&
                    canceledOrders.map((order, index) => (
                      <Draggable key={order.id} draggableId={order.id} index={index}>
                        {(dragProvided) => (
                          <div
                            ref={dragProvided.innerRef}
                            {...dragProvided.draggableProps}
                            {...dragProvided.dragHandleProps}
                            className="rounded border border-red-200 bg-white p-3 text-sm opacity-70"
                          >
                            <OrderCard
                              order={order}
                              payment={findPayment(order.id)}
                              onConfirmPayment={handleConfirmPayment}
                              onRefund={handleRefund}
                            />
                          </div>
                        )}
                      </Draggable>
                    ))}
                  {provided.placeholder}
                </div>
              </div>
            )}
          </Droppable>
        </div>
      </DragDropContext>
    </div>
  );
}

function OrderCard({
  order,
  payment,
  onConfirmPayment,
  onRefund,
}: {
  order: AdminOrder;
  payment: AdminPayment | undefined;
  onConfirmPayment: (paymentId: string) => void;
  onRefund: (paymentId: string) => void;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{order.recipientName}</p>
      <p className="text-xs text-gray-500">{order.recipientPhone}</p>
      <p className="text-xs text-gray-500">{order.shippingAddress}</p>
      <p className="font-medium">{order.totalAmount.toLocaleString()}원</p>

      {payment?.status === 'PENDING' && (
        <button
          type="button"
          onClick={() => onConfirmPayment(payment.id)}
          className="mt-1 rounded bg-brand-600 px-2 py-1 text-xs text-white"
        >
          입금 확인 ({payment.depositorName})
        </button>
      )}
      {payment?.status === 'CONFIRMED' && (
        <>
          <p className="text-xs text-gray-400">
            입금확인: {payment.confirmedAt ? new Date(payment.confirmedAt).toLocaleString('ko-KR') : '-'}
          </p>
          <button
            type="button"
            onClick={() => onRefund(payment.id)}
            className="mt-1 rounded border border-red-300 px-2 py-1 text-xs text-red-500"
          >
            환불 처리
          </button>
        </>
      )}
      {payment?.status === 'REFUNDED' && (
        <p className="text-xs text-gray-400">
          환불됨: {payment.refundedAt ? new Date(payment.refundedAt).toLocaleString('ko-KR') : '-'}
        </p>
      )}

      {order.shippedAt && (
        <p className="text-xs text-gray-400">
          발송: {new Date(order.shippedAt).toLocaleString('ko-KR')}
          {order.courier && ` · ${order.courier} ${order.trackingNumber}`}
        </p>
      )}
      {order.deliveredAt && (
        <p className="text-xs text-gray-400">
          배송완료: {new Date(order.deliveredAt).toLocaleString('ko-KR')}
        </p>
      )}
      {order.status === 'CANCELED' && order.cancelReason && (
        <p className="text-xs text-gray-400">사유: {order.cancelReason}</p>
      )}
    </div>
  );
}
