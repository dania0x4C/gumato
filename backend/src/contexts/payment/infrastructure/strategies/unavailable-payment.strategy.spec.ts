import { ServiceUnavailableException } from '@nestjs/common';
import { TossStrategy } from './toss.strategy';
import { KakaoPayStrategy } from './kakao-pay.strategy';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { Order } from '../../../order/domain/order.entity';
import { Payment } from '../../domain/payment.entity';

// CardStrategy는 토스페이먼츠 결제위젯으로 실연동되어 이 그룹에서 빠졌습니다.
// (card.strategy.spec.ts에서 별도로 검증)
describe.each([
  ['TossStrategy', new TossStrategy(), PaymentMethod.TOSS],
  ['KakaoPayStrategy', new KakaoPayStrategy(), PaymentMethod.KAKAO_PAY],
])('%s (실제 PG 연동 전 스텁)', (_name, strategy, method) => {
  it('method는 해당 결제수단으로 설정된다', () => {
    expect(strategy.method).toBe(method);
  });

  it('initiate 호출 시 503 예외를 던진다', async () => {
    await expect(strategy.initiate({} as Order, { depositorName: '홍길동' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('confirm 호출 시 503 예외를 던진다', async () => {
    await expect(strategy.confirm({} as Payment)).rejects.toThrow(ServiceUnavailableException);
  });

  it('refund 호출 시 503 예외를 던진다', async () => {
    await expect(strategy.refund({} as Payment, '사유')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
