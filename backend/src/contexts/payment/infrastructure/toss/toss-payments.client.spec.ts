import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { TossPaymentsClient, TossUnknownResultError } from './toss-payments.client';

describe('TossPaymentsClient', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  let secretKey: string;
  let client: TossPaymentsClient;

  beforeEach(() => {
    secretKey = 'test_sk_abc';
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    client = new TossPaymentsClient({
      get: jest
        .fn()
        .mockImplementation((key: string) =>
          key === 'payment.tossSecretKey'
            ? secretKey
            : key === 'payment.tossApiBaseUrl' || key.startsWith('app.')
              ? undefined
              : 1000,
        ),
    } as unknown as ConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const respond = (status: number, body: unknown) =>
    fetchMock.mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    });

  it('시크릿 키를 Basic 인증으로, 멱등키를 Idempotency-Key 헤더로 보낸다', async () => {
    respond(200, { status: 'DONE' });

    await client.confirm('pk-1', 'order-1', 10000, 'confirm-order-1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.tosspayments.com/v1/payments/confirm');
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from('test_sk_abc:').toString('base64')}`,
    );
    expect(init.headers['Idempotency-Key']).toBe('confirm-order-1');
    expect(JSON.parse(init.body)).toEqual({
      paymentKey: 'pk-1',
      orderId: 'order-1',
      amount: 10000,
    });
    expect(init.signal).toBeDefined();
  });

  it('4xx는 토스 오류 코드와 메시지를 담은 TossApiError(명확한 거절)로 던진다', async () => {
    respond(400, { code: 'REJECT_CARD_COMPANY', message: '카드사 거절' });

    await expect(client.confirm('pk-1', 'order-1', 10000, 'k')).rejects.toEqual(
      expect.objectContaining({ code: 'REJECT_CARD_COMPANY', message: '카드사 거절' }),
    );
  });

  it('5xx와 처리 중(409 IDEMPOTENT_REQUEST_PROCESSING)은 결과 불명으로 던진다', async () => {
    respond(500, { code: 'FAILED_INTERNAL_SYSTEM_PROCESSING', message: '내부 오류' });
    await expect(client.cancel('pk-1', { cancelReason: 'r' }, 'k')).rejects.toBeInstanceOf(
      TossUnknownResultError,
    );

    respond(409, { code: 'IDEMPOTENT_REQUEST_PROCESSING', message: '처리 중' });
    await expect(client.cancel('pk-1', { cancelReason: 'r' }, 'k')).rejects.toBeInstanceOf(
      TossUnknownResultError,
    );
  });

  it('네트워크 오류/타임아웃은 결과 불명으로 던진다', async () => {
    fetchMock.mockRejectedValue(new Error('aborted'));

    await expect(client.getPayment('pk-1')).rejects.toBeInstanceOf(TossUnknownResultError);
  });

  it('시크릿 키가 없으면 호출하지 않는다', async () => {
    secretKey = '';

    await expect(client.getPayment('pk-1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('keyProblem(키 설정 실수 차단)', () => {
    const build = (values: Record<string, unknown>) =>
      new TossPaymentsClient({
        get: jest.fn().mockImplementation((key: string) => values[key]),
      } as unknown as ConfigService);

    it('운영(공개 배포)에서 테스트 키면 결제를 막는다', () => {
      const prod = build({ 'payment.tossSecretKey': 'test_sk_x', 'app.nodeEnv': 'production' });
      expect(prod.keyProblem()).toContain('테스트 키');
      expect(prod.isConfigured()).toBe(false);

      const httpsFront = build({
        'payment.tossSecretKey': 'test_sk_x',
        'app.nodeEnv': 'development',
        'app.frontendUrl': 'https://gumato.kro.kr',
      });
      expect(httpsFront.isConfigured()).toBe(false);
    });

    it('명시적으로 허용하면(스테이징) 운영에서도 테스트 키를 쓸 수 있다', () => {
      const staging = build({
        'payment.tossSecretKey': 'test_sk_x',
        'app.nodeEnv': 'production',
        'payment.allowTestKeysInProduction': true,
      });
      expect(staging.isConfigured()).toBe(true);
    });

    it('결제위젯 연동 키(gsk)는 막는다', () => {
      expect(build({ 'payment.tossSecretKey': 'test_gsk_x' }).keyProblem()).toContain('결제위젯');
    });

    it('로컬 개발의 테스트 키와 운영의 라이브 키는 정상', () => {
      expect(build({ 'payment.tossSecretKey': 'test_sk_x' }).isConfigured()).toBe(true);
      expect(
        build({ 'payment.tossSecretKey': 'live_sk_x', 'app.nodeEnv': 'production' }).isConfigured(),
      ).toBe(true);
    });
  });
});
