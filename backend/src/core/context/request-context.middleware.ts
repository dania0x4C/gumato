import { NextFunction, Request, Response } from 'express';
import { requestContextStorage } from './request-context';

// trust proxy 설정이 끝난 뒤(main.ts)에 등록해야 req.ip가 실제 클라이언트 IP를 가리킵니다.
export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  requestContextStorage.run(
    { ipAddress: req.ip ?? 'unknown', userAgent: req.headers['user-agent'] ?? null },
    next,
  );
}
