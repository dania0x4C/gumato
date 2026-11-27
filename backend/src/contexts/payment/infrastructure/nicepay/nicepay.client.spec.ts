import { createHash } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { NicepayClient, NICEPAY_API_BASE, toPgPayment } from './nicepay.client';
import { PgApiError, PgUnknownResultError } from '../pg/pg-payment.types';
import { NicepayTransaction } from './nicepay.types';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const tx = (overrides: Partial<NicepayTransaction> = {}): NicepayTransaction => ({
  resultCode: '0000',
  resultMsg: '정상 처리되었습니다.',
  tid: 'tid-1',
  orderId: 'order-1',
  status: 'paid',
  payMethod: 'card',
  amount: 10000,
  balanceAmt: 10000,
  paidAt: '2026-11-27T10:00:00.000+0900',
  ...overrides,
});

describe('toPgPayment', () => {
  it('결제 완료(paid)를 DONE으로 바꾼다', () => {
    const pg = toPgPayment(tx());
    expect(pg).toEqual(
      expect.objectContaining({
        transactionId: 'tid-1',
        status: 'DONE',
        totalAmount: 10000,
        balanceAmount: 10000,
        virtualAccount: null,
        cancels: [],
      }),
    );
    expect(pg.approvedAt?.toISOString()).toBe('2026-11-27T01:00:00.000Z');
  });

  it('가상계좌가 발급된 ready는 입금 대기(WAITING_FOR_DEPOSIT)로 보고 계좌·기한을 옮긴다', () => {
    const pg = toPgPayment(
      tx({
        status: 'ready',
        payMethod: 'vbank',
        paidAt: '0',
        vbank: {
          vbankCode: '020',
          vbankName: '우리은행',
          vbankNumber: '1234567890',
          vbankExpDate: '2026-11-28T23:59:59.000+0900',
          vbankHolder: 'Gumato',
        },
      }),
    );
    expect(pg.status).toBe('WAITING_FOR_DEPOSIT');
    expect(pg.approvedAt).toBeNull();
    expect(pg.virtualAccount).toEqual({
      bankCode: '020',
      accountNumber: '1234567890',
      holderName: 'Gumato',
      dueAt: new Date('2026-11-28T14:59:59.000Z'),
    });
  });

  it('부분취소 내역과 방금 취소의 거래 번호를 옮긴다', () => {
    const pg = toPgPayment(
      tx({
        status: 'partialCancelled',
        balanceAmt: 7000,
        cancelledTid: 'cancel-1',
        cancels: [
          {
            tid: 'cancel-1',
            amount: 3000,
            reason: '일부 품절',
            cancelledAt: '2026-11-27T11:00:00.000+0900',
          },
        ],
      }),
    );
    expect(pg.status).toBe('PARTIAL_CANCELED');
    expect(pg.lastCancelTransactionId).toBe('cancel-1');
    expect(pg.cancels).toEqual([
      {
        transactionId: 'cancel-1',
        amount: 3000,
        reason: '일부 품절',
        canceledAt: new Date('2026-11-27T02:00:00.000Z'),
      },
    ]);
  });
});

describe('NicepayClient', () => {
  let config: Record<string, unknown>;
  let client: NicepayClient;
  let fetchMock: jest.SpyInstance;

  const respond = (status: number, body: unknown) =>
    fetchMock.mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    } as Response);

  beforeEach(() => {
    config = {
      'payment.nicepayClientId': 'S2_client',
      'payment.nicepaySecretKey': 'secret',
      'payment.nicepayEnv': 'sandbox',
      'payment.nicepayTimeoutMs': 1000,
      'app.nodeEnv': 'development',
      'app.frontendUrl': 'http://localhost:3001',
    };
    client = new NicepayClient({
      get: jest.fn().mockImplementation((key: string) => config[key]),
    } as unknown as ConfigService);
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => fetchMock.mockRestore());

  it('샌드박스면 샌드박스 API로, Basic(clientId:secretKey) 인증으로 승인한다', async () => {
    respond(200, tx());

    const pg = await client.approve('tid-1', 10000);

    expect(pg.status).toBe('DONE');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${NICEPAY_API_BASE.sandbox}/v1/payments/tid-1`);
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from('S2_client:secret').toString('base64')}`,
    );
    expect(JSON.parse(init.body)).toEqual({ amount: 10000 });
  });

  it('운영(production)이면 운영 API를 쓴다', async () => {
    config['payment.nicepayEnv'] = 'production';
    config['payment.nicepayClientId'] = 'R2_live';
    respond(200, tx());

    await client.getPayment('tid-1');

    expect(fetchMock.mock.calls[0][0]).toBe(`${NICEPAY_API_BASE.production}/v1/payments/tid-1`);
  });

  it('HTTP 200이어도 결과코드가 실패면 PgApiError로 던진다', async () => {
    respond(200, { resultCode: '3011', resultMsg: '카드번호 오류' });

    await expect(client.approve('tid-1', 10000)).rejects.toEqual(
      expect.objectContaining({ code: '3011', message: '카드번호 오류' }),
    );
    await expect(client.approve('tid-1', 10000)).rejects.toBeInstanceOf(PgApiError);
  });

  it('5xx와 네트워크 오류는 결과 불명(PgUnknownResultError)으로 던진다', async () => {
    respond(502, {});
    await expect(client.getPayment('tid-1')).rejects.toBeInstanceOf(PgUnknownResultError);

    fetchMock.mockRejectedValue(new Error('ECONNRESET'));
    await expect(client.getPayment('tid-1')).rejects.toBeInstanceOf(PgUnknownResultError);
  });

  it('취소는 요청 ID를 orderId로, 환불계좌를 숫자만 남겨 보낸다', async () => {
    respond(200, tx({ resultCode: '2001', status: 'cancelled', balanceAmt: 0 }));

    const pg = await client.cancel(
      'tid-1',
      {
        reason: '고객 취소',
        amount: 3000,
        taxFreeAmount: 3000,
        refundAccount: { bankCode: '020', accountNumber: '1002-123-456', holderName: '홍길동' },
      },
      'request-1',
    );

    expect(pg.status).toBe('CANCELED');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${NICEPAY_API_BASE.sandbox}/v1/payments/tid-1/cancel`);
    expect(JSON.parse(init.body)).toEqual({
      reason: '고객 취소',
      orderId: 'request-1',
      cancelAmt: 3000,
      taxFreeAmt: 3000,
      refundAccount: '1002123456',
      refundBankCode: '020',
      refundHolder: '홍길동',
    });
  });

  it('결제창 인증 서명과 거래 서명을 검증한다', () => {
    const auth = sha256('token' + 'S2_client' + '10000' + 'secret');
    expect(client.verifyAuthSignature('token', '10000', auth)).toBe(true);
    expect(client.verifyAuthSignature('token', '100', auth)).toBe(false);

    const txSig = sha256('tid-1' + '10000' + '2026-11-27T10:00:00.000+0900' + 'secret');
    expect(
      client.verifyTransactionSignature('tid-1', 10000, '2026-11-27T10:00:00.000+0900', txSig),
    ).toBe(true);
    expect(client.verifyTransactionSignature('tid-1', 10000, 'other', txSig)).toBe(false);
  });

  it('공개 배포에서 샌드박스면 결제를 막는다(테스트 결제로 상품이 나가는 사고 방지)', async () => {
    config['app.frontendUrl'] = 'https://gumato.kro.kr';

    expect(client.keyProblem()).toContain('샌드박스');
    expect(client.isConfigured()).toBe(false);
    await expect(client.getPayment('tid-1')).rejects.toThrow('온라인 결제 설정을 확인');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('의도한 경우(ALLOW_TEST_PAYMENT_KEYS)에는 공개 배포에서도 샌드박스를 허용한다', () => {
    config['app.frontendUrl'] = 'https://gumato.kro.kr';
    config['payment.allowTestKeysInProduction'] = true;

    expect(client.keyProblem()).toBeNull();
    expect(client.isConfigured()).toBe(true);
  });

  it('키와 환경이 엇갈리면(운영 키+sandbox, 샌드박스 키+production) 원인을 알려주고 막는다', () => {
    config['payment.nicepayClientId'] = 'R2_live';
    expect(client.keyProblem()).toContain('NICEPAY_ENV=production');
    expect(client.isConfigured()).toBe(false);

    config['payment.nicepayClientId'] = 'S2_client';
    config['payment.nicepayEnv'] = 'production';
    expect(client.keyProblem()).toContain('샌드박스 키');
    expect(client.isConfigured()).toBe(false);
  });

  it('키가 비어있으면 설정 안 됨으로 본다', () => {
    config['payment.nicepaySecretKey'] = '';
    expect(client.isConfigured()).toBe(false);
  });
});
