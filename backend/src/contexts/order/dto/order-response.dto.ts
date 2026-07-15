import { Order } from '../domain/order.entity';
import { OrderStatus } from '../domain/order-status.enum';

export interface OrderItemResponseDto {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderResponseDto {
  id: string;
  status: OrderStatus;
  totalAmount: number;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  items: OrderItemResponseDto[];
  createdAt: Date;
}

export const toOrderResponseDto = (order: Order): OrderResponseDto => ({
  id: order.id,
  status: order.status,
  totalAmount: Number(order.totalAmount),
  recipientName: order.recipientName,
  recipientPhone: order.recipientPhone,
  shippingAddress: order.shippingAddress,
  items: order.items.map((item) => ({
    productId: item.product.id,
    productName: item.productName,
    unitPrice: Number(item.unitPrice),
    quantity: item.quantity,
  })),
  createdAt: order.createdAt,
});
