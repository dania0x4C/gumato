import { Order } from '../../order/domain/order.entity';
import { Payment } from './payment.entity';
import { PaymentMethod } from './payment-method.enum';

export interface InitiatePaymentPayload {
  depositorName: string;
}

export const PAYMENT_STRATEGIES = 'PAYMENT_STRATEGIES';

export interface PaymentStrategy {
  readonly method: PaymentMethod;
  initiate(order: Order, payload: InitiatePaymentPayload): Promise<Payment>;
  confirm(payment: Payment): Promise<Payment>;
  refund(payment: Payment, reason: string): Promise<Payment>;
}
