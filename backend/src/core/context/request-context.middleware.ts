import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { requestContextStorage } from './request-context';

const CORRELATION_ID_HEADER = 'x-request-id';

// trust proxy 설정이 끝난 뒤(main.ts)에 등록해야 req.ip가 실제 클라이언트 IP를 가리킵니다.
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  // 클라이언트(또는 앞단 프록시)가 이미 요청 ID를 실어 보냈다면 그대로 이어받고,
  // 없으면 새로 발급합니다 — 여러 서비스를 거치는 요청도 하나의 ID로 추적할 수 있게 합니다.
  const forwardedId = req.headers[CORRELATION_ID_HEADER];
  const correlationId = (Array.isArray(forwardedId) ? forwardedId[0] : forwardedId) ?? randomUUID();
  res.setHeader(CORRELATION_ID_HEADER, correlationId);

  requestContextStorage.run(
    { ipAddress: req.ip ?? 'unknown', userAgent: req.headers['user-agent'] ?? null, correlationId },
    next,
  );
}
