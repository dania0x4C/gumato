import { Injectable } from '@nestjs/common';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { UnavailablePaymentStrategy } from './unavailable-payment.strategy';

// TODO: 카카오페이 가맹점 코드/API 키 발급 후 이 클래스를 실제 연동으로 교체하세요.
@Injectable()
export class KakaoPayStrategy extends UnavailablePaymentStrategy {
  readonly method = PaymentMethod.KAKAO_PAY;
}
