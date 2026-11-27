import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TossCancelRequest, TossPayment } from './toss-payment.types';

const DEFAULT_TOSS_API_BASE = 'https://api.tosspayments.com';

// 토스가 4xx/5xx로 "명확하게 거절"한 경우입니다. 돈이 움직이지 않았다고 판단할 수 있습니다.
export class TossApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
    this.name = 'TossApiError';
  }
}

// 타임아웃/네트워크 오류처럼 "토스가 처리했는지 알 수 없는" 경우입니다. 이때 실패로
// 단정하면 돈은 빠졌는데 주문은 취소되는 불일치가 생기므로, 호출부는 반드시 결제 조회
// API로 실제 상태를 다시 확인해야 합니다.
export class TossUnknownResultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TossUnknownResultError';
  }
}

interface TossErrorBody {
  code?: string;
  message?: string;
}

@Injectable()
export class TossPaymentsClient {
  private readonly logger = new Logger(TossPaymentsClient.name);

  constructor(private readonly configService: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.configService.get<string>('payment.tossSecretKey'));
  }

  // POST API는 Idempotency-Key를 붙여, 타임아웃 후 같은 키로 재시도해도 토스가 한 번만
  // 처리하도록 합니다(키 유효기간 15일, 최대 300자).
  async confirm(
    paymentKey: string,
    orderId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<TossPayment> {
    return this.request<TossPayment>(
      'POST',
      '/confirm',
      { paymentKey, orderId, amount },
      idempotencyKey,
    );
  }

  async getPayment(paymentKey: string): Promise<TossPayment> {
    return this.request<TossPayment>('GET', `/${encodeURIComponent(paymentKey)}`);
  }

  async getPaymentByOrderId(orderId: string): Promise<TossPayment> {
    return this.request<TossPayment>('GET', `/orders/${encodeURIComponent(orderId)}`);
  }

  async cancel(
    paymentKey: string,
    body: TossCancelRequest,
    idempotencyKey: string,
  ): Promise<TossPayment> {
    return this.request<TossPayment>(
      'POST',
      `/${encodeURIComponent(paymentKey)}/cancel`,
      body,
      idempotencyKey,
    );
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    const secretKey = this.configService.get<string>('payment.tossSecretKey');
    if (!secretKey) {
      throw new ServiceUnavailableException('토스 결제가 아직 설정되지 않았습니다.');
    }
    const timeoutMs = this.configService.get<number>('payment.tossTimeoutMs') ?? 20_000;

    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    let response: Response;
    try {
      const baseUrl =
        this.configService.get<string>('payment.tossApiBaseUrl') ?? DEFAULT_TOSS_API_BASE;
      response = await fetch(`${baseUrl}/v1/payments${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // paymentKey 등은 로그에 남기지 않고 경로 종류만 남깁니다.
      this.logger.warn(
        `토스 API 응답 없음 (${method} ${path.split('/')[1] ?? ''}): ${String(error)}`,
      );
      throw new TossUnknownResultError('결제사 응답이 지연되고 있습니다.');
    }

    if (response.ok) {
      return (await response.json()) as T;
    }

    const errorBody = (await response.json().catch(() => ({}))) as TossErrorBody;
    // 5xx나 처리 중(409 IDEMPOTENT_REQUEST_PROCESSING)은 토스 쪽에서 처리됐는지 확신할 수
    // 없으므로 "결과 불명"으로 취급합니다.
    if (response.status >= 500 || errorBody.code === 'IDEMPOTENT_REQUEST_PROCESSING') {
      throw new TossUnknownResultError(
        errorBody.message ?? '결제사 처리 결과를 확인하지 못했습니다.',
      );
    }
    throw new TossApiError(
      errorBody.code ?? 'UNKNOWN',
      errorBody.message ?? '결제 요청이 거절되었습니다.',
      response.status,
    );
  }
}
