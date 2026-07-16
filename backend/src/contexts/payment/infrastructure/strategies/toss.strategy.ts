import { Injectable } from '@nestjs/common';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { UnavailablePaymentStrategy } from './unavailable-payment.strategy';

// TODO: 토스페이먼츠 API 키 발급 후 이 클래스를 실제 연동으로 교체하세요.
// (가상계좌 발급 시 initiate에서 발급 API를 호출하고, 입금 웹훅에서 confirm을 호출하도록 연결)
@Injectable()
export class TossStrategy extends UnavailablePaymentStrategy {
  readonly method = PaymentMethod.TOSS;
}
