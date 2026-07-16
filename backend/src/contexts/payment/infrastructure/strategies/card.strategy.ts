import { Injectable } from '@nestjs/common';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { UnavailablePaymentStrategy } from './unavailable-payment.strategy';

// TODO: 카드 PG(예: 토스페이먼츠, 이니시스 등) 연동 시 이 클래스를 실제 SDK 호출로 교체하세요.
@Injectable()
export class CardStrategy extends UnavailablePaymentStrategy {
  readonly method = PaymentMethod.CARD;
}
