import { Order } from '../domain/order.entity';
import { OrderStatus } from '../domain/order-status.enum';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export interface OrderItemResponseDto {
  productId: string;
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
}

export interface OrderResponseDto {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  itemsAmount: number;
  shippingFee: number;
  couponCode: string | null;
  discountAmount: number;
  totalAmount: number;
  recipientName: string;
  recipientPhone: string;
  recipientEmail: string | null;
  shippingAddress: string;
  deliveryMessage: string | null;
  items: OrderItemResponseDto[];
  cancelReason: string | null;
  cancelReasonCategory: CancellationReasonCategory | null;
  canceledAt: Date | null;
  courier: string | null;
  trackingNumber: string | null;
  paymentDueAt: Date | null;
  paymentHoldAt: Date | null;
  paymentHoldReason: string | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
}

export const toOrderResponseDto = (order: Order): OrderResponseDto => ({
  id: order.id,
  orderNumber: order.orderNumber,
  status: order.status,
  itemsAmount: Number(order.itemsAmount),
  shippingFee: Number(order.shippingFee),
  couponCode: order.couponCode,
  discountAmount: Number(order.discountAmount),
  totalAmount: Number(order.totalAmount),
  recipientName: order.recipientName,
  recipientPhone: order.recipientPhone,
  recipientEmail: order.recipientEmail,
  shippingAddress: order.shippingAddress,
  deliveryMessage: order.deliveryMessage,
  items: order.items.map((item) => ({
    productId: item.product.id,
    productName: item.productName,
    optionName: item.optionName,
    unitPrice: Number(item.unitPrice),
    quantity: item.quantity,
  })),
  cancelReason: order.cancelReason,
  cancelReasonCategory: order.cancelReasonCategory,
  canceledAt: order.canceledAt,
  courier: order.courier,
  trackingNumber: order.trackingNumber,
  paymentDueAt: order.paymentDueAt,
  paymentHoldAt: order.paymentHoldAt ?? null,
  paymentHoldReason: order.paymentHoldReason ?? null,
  shippedAt: order.shippedAt,
  deliveredAt: order.deliveredAt,
  createdAt: order.createdAt,
});
