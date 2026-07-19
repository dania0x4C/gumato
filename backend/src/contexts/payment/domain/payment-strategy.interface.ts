import { Order } from '../../order/domain/order.entity';
import { Payment } from './payment.entity';
import { PaymentMethod } from './payment-method.enum';

export interface InitiatePaymentPayload {
  depositorName: string;
}

// PG 위젯(토스페이먼츠 등)이 결제 승인 콜백에서 돌려주는 값들입니다. 무통장입금처럼
// 관리자가 수동으로 확인하는 결제수단은 이 값 없이 confirm()이 호출됩니다.
export interface ConfirmContext {
  paymentKey?: string;
  amount?: number;
}

export const PAYMENT_STRATEGIES = 'PAYMENT_STRATEGIES';

export interface PaymentStrategy {
  readonly method: PaymentMethod;
  initiate(order: Order, payload: InitiatePaymentPayload): Promise<Payment>;
  confirm(payment: Payment, context?: ConfirmContext): Promise<Payment>;
  // refundAccount는 무통장입금처럼 PG를 거치지 않아 관리자가 수동으로 돈을 보내야 하는
  // 결제수단에서만 의미가 있습니다. 카드 결제는 PG가 결제한 카드로 자동 환불하므로 무시합니다.
  refund(payment: Payment, reason: string, refundAccount?: string): Promise<Payment>;
}
