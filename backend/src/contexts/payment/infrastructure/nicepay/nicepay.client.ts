import { createHash, timingSafeEqual } from 'crypto';
import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isPublicDeployment } from '../../../../core/config/deployment.util';
import {
  PgApiError,
  PgCancelRequest,
  PgPayment,
  PgPaymentStatus,
  PgUnknownResultError,
} from '../pg/pg-payment.types';
import { NicepayCancelBody, NicepayStatus, NicepayTransaction } from './nicepay.types';
import { parseNicepayDate } from './nicepay-date.util';

export const NICEPAY_API_BASE = {
  sandbox: 'https://sandbox-api.nicepay.co.kr',
  production: 'https://api.nicepay.co.kr',
} as const;

// 성공 결과코드입니다. 새 API는 0000으로 통일됐지만, 취소는 2001(취소 성공)/2211(환불 성공)로
// 올 수 있고 결제수단별 예전 성공코드(3001 카드, 4000 계좌이체, 4100 가상계좌 발급)도 받아줍니다.
const SUCCESS_CODES = new Set(['0000', '2001', '2211', '3001', '4000', '4100']);

const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

const safeEqualHex = (a: string, b: string): boolean => {
  const left = Buffer.from(a.toLowerCase());
  const right = Buffer.from(b.toLowerCase());
  return left.length === right.length && timingSafeEqual(left, right);
};

const STATUS_MAP: Record<NicepayStatus, PgPaymentStatus> = {
  paid: 'DONE',
  ready: 'READY',
  failed: 'FAILED',
  cancelled: 'CANCELED',
  partialCancelled: 'PARTIAL_CANCELED',
  expired: 'EXPIRED',
};

// 나이스페이 응답을 공통 결제 객체로 바꿉니다.
export const toPgPayment = (tx: NicepayTransaction): PgPayment => {
  let status = STATUS_MAP[tx.status] ?? 'READY';
  // 가상계좌는 발급(채번)되면 ready로 오며, 이때가 입금 대기입니다.
  if (status === 'READY' && tx.vbank?.vbankNumber) {
    status = 'WAITING_FOR_DEPOSIT';
  }
  return {
    transactionId: tx.tid,
    orderId: tx.orderId,
    status,
    totalAmount: Number(tx.amount),
    balanceAmount: Number(tx.balanceAmt ?? tx.amount),
    approvedAt: parseNicepayDate(tx.paidAt),
    virtualAccount: tx.vbank?.vbankNumber
      ? {
          bankCode: tx.vbank.vbankCode,
          accountNumber: tx.vbank.vbankNumber,
          holderName: tx.vbank.vbankHolder ?? null,
          dueAt: parseNicepayDate(tx.vbank.vbankExpDate),
        }
      : null,
    cancels: (tx.cancels ?? []).map((cancel) => ({
      transactionId: cancel.tid,
      amount: Number(cancel.amount),
      reason: cancel.reason ?? '',
      canceledAt: parseNicepayDate(cancel.cancelledAt),
    })),
    lastCancelTransactionId: tx.cancelledTid ?? null,
  };
};

// 나이스페이먼츠 Server 승인 모델 클라이언트입니다(Basic 인증: base64(clientId:secretKey)).
// 결제창(JS SDK)은 인증까지만 하고, 실제 결제(승인)는 서버가 이 클라이언트로 확정합니다.
@Injectable()
export class NicepayClient implements OnModuleInit {
  private readonly logger = new Logger(NicepayClient.name);

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const problem = this.keyProblem();
    if (problem) {
      this.logger.error(problem);
    }
  }

  clientId(): string {
    return this.configService.get<string>('payment.nicepayClientId') ?? '';
  }

  private secretKey(): string {
    return this.configService.get<string>('payment.nicepaySecretKey') ?? '';
  }

  isSandbox(): boolean {
    return this.configService.get<string>('payment.nicepayEnv') !== 'production';
  }

  // 결제를 막아야 하는 키 설정 문제를 설명합니다. 문제가 없으면 null입니다.
  // 운영에서 샌드박스 키를 쓰면 실제 돈 없이 "결제완료"가 되어 상품이 그대로 나갑니다.
  keyProblem(): string | null {
    if (!this.clientId() || !this.secretKey()) {
      return null;
    }
    // 키와 환경이 엇갈리면 모든 결제가 인증 오류로 실패하므로 원인을 바로 알려줍니다.
    // (샌드박스 키는 S1_/S2_, 운영 키는 R1_/R2_로 시작합니다.)
    if (this.isSandbox() && /^R[12]_/.test(this.clientId())) {
      return '나이스페이 운영 키(R1_/R2_)가 설정됐는데 NICEPAY_ENV가 sandbox입니다. NICEPAY_ENV=production으로 바꿔주세요.';
    }
    if (!this.isSandbox() && /^S[12]_/.test(this.clientId())) {
      return '나이스페이 샌드박스 키(S1_/S2_)가 설정됐는데 NICEPAY_ENV가 production입니다. 운영 키로 바꾸거나 NICEPAY_ENV=sandbox로 두세요.';
    }
    const allowTestKeys = this.configService.get<boolean>('payment.allowTestKeysInProduction');
    if (isPublicDeployment(this.configService) && this.isSandbox() && !allowTestKeys) {
      return '운영 환경이 나이스페이 샌드박스(NICEPAY_ENV=sandbox)로 설정되어 있습니다. 실제 돈 없이 결제완료가 되지 않도록 온라인 결제를 막습니다(운영 키와 NICEPAY_ENV=production으로 바꾸거나, 의도한 경우 ALLOW_TEST_PAYMENT_KEYS=true).';
    }
    return null;
  }

  isConfigured(): boolean {
    return Boolean(this.clientId() && this.secretKey()) && !this.keyProblem();
  }

  // 결제창 인증 결과(returnUrl POST)의 위변조 검증값입니다.
  verifyAuthSignature(authToken: string, amount: string | number, signature: string): boolean {
    if (!authToken || !signature) {
      return false;
    }
    const expected = sha256Hex(`${authToken}${this.clientId()}${amount}${this.secretKey()}`);
    return safeEqualHex(expected, signature);
  }

  // 승인·조회·취소 응답과 웹훅의 위변조 검증값입니다.
  verifyTransactionSignature(
    tid: string,
    amount: string | number,
    ediDate: string,
    signature: string,
  ): boolean {
    if (!tid || !ediDate || !signature) {
      return false;
    }
    const expected = sha256Hex(`${tid}${amount}${ediDate}${this.secretKey()}`);
    return safeEqualHex(expected, signature);
  }

  // 결제(승인)입니다. 카드는 여기서 돈이 빠지고, 가상계좌는 계좌가 발급됩니다.
  async approve(tid: string, amount: number): Promise<PgPayment> {
    return toPgPayment(
      await this.request('POST', `/v1/payments/${encodeURIComponent(tid)}`, { amount }),
    );
  }

  async getPayment(tid: string): Promise<PgPayment> {
    return toPgPayment(await this.request('GET', `/v1/payments/${encodeURIComponent(tid)}`));
  }

  async getPaymentByOrderId(orderId: string): Promise<PgPayment> {
    return toPgPayment(
      await this.request('GET', `/v1/payments/find/${encodeURIComponent(orderId)}`),
    );
  }

  // requestId는 취소 요청마다 고유한 값(최대 64자)입니다. 나이스페이 취소 API의 orderId로
  // 보내며, 같은 값으로 다시 보낸 부분취소는 거절되므로 재시도해도 두 번 취소되지 않습니다.
  async cancel(tid: string, request: PgCancelRequest, requestId: string): Promise<PgPayment> {
    const body: NicepayCancelBody = {
      reason: request.reason.slice(0, 100),
      orderId: requestId.slice(0, 64),
    };
    if (request.amount !== undefined) {
      body.cancelAmt = request.amount;
    }
    if (request.taxFreeAmount !== undefined) {
      body.taxFreeAmt = request.taxFreeAmount;
    }
    if (request.refundAccount) {
      body.refundAccount = request.refundAccount.accountNumber.replace(/[^0-9]/g, '');
      body.refundBankCode = request.refundAccount.bankCode;
      body.refundHolder = request.refundAccount.holderName;
    }
    return toPgPayment(
      await this.request('POST', `/v1/payments/${encodeURIComponent(tid)}/cancel`, body),
    );
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<NicepayTransaction> {
    if (!this.clientId() || !this.secretKey()) {
      throw new ServiceUnavailableException('온라인 결제가 아직 설정되지 않았습니다.');
    }
    if (this.keyProblem()) {
      throw new ServiceUnavailableException(
        '온라인 결제 설정을 확인하고 있습니다. 잠시 후 다시 시도해주세요.',
      );
    }
    const timeoutMs = this.configService.get<number>('payment.nicepayTimeoutMs') ?? 20_000;
    const baseUrl =
      this.configService.get<string>('payment.nicepayApiBaseUrl') ||
      (this.isSandbox() ? NICEPAY_API_BASE.sandbox : NICEPAY_API_BASE.production);
    const credentials = Buffer.from(`${this.clientId()}:${this.secretKey()}`).toString('base64');

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${credentials}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json;charset=utf-8' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // tid 등은 로그에 남기지 않고 API 종류만 남깁니다.
      this.logger.warn(`나이스페이 응답 없음 (${method} ${this.describe(path)}): ${String(error)}`);
      throw new PgUnknownResultError('결제사 응답이 지연되고 있습니다.');
    }

    if (response.status >= 500) {
      throw new PgUnknownResultError('결제사 처리 결과를 확인하지 못했습니다.');
    }
    const data = (await response.json().catch(() => null)) as NicepayTransaction | null;
    if (!data) {
      if (response.ok) {
        throw new PgUnknownResultError('결제사 응답을 해석하지 못했습니다.');
      }
      throw new PgApiError(String(response.status), '결제 요청이 거절되었습니다.', response.status);
    }
    if (!response.ok || !SUCCESS_CODES.has(data.resultCode)) {
      throw new PgApiError(
        data.resultCode ?? String(response.status),
        data.resultMsg ?? '결제 요청이 거절되었습니다.',
        response.status,
      );
    }
    return data;
  }

  private describe(path: string): string {
    if (path.endsWith('/cancel')) return 'cancel';
    if (path.includes('/find/')) return 'find';
    return path.split('/')[2] ?? '';
  }
}
