import { ServiceUnavailableException } from '@nestjs/common';
import { Order } from '../../../order/domain/order.entity';
import { Payment } from '../../domain/payment.entity';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { InitiatePaymentPayload, PaymentStrategy } from '../../domain/payment-strategy.interface';

// 실제 PG 연동 전까지 결제수단 자리를 미리 잡아두는 뼈대 전략입니다.
// 실제 연동 시에는 이 클래스를 상속하는 대신, 해당 PG SDK를 호출하는 새 전략 클래스로 교체하세요.
export abstract class UnavailablePaymentStrategy implements PaymentStrategy {
  abstract readonly method: PaymentMethod;

  async initiate(_order: Order, _payload: InitiatePaymentPayload): Promise<Payment> {
    throw new ServiceUnavailableException(`${this.method} 결제 수단은 아직 준비 중입니다.`);
  }

  async confirm(_payment: Payment): Promise<Payment> {
    throw new ServiceUnavailableException(`${this.method} 결제 수단은 아직 준비 중입니다.`);
  }

  async refund(_payment: Payment, _reason: string): Promise<Payment> {
    throw new ServiceUnavailableException(`${this.method} 결제 수단은 아직 준비 중입니다.`);
  }
}
