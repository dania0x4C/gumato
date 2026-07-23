import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { logger } from './pino-logger';
import { requestContextStorage } from '../context/request-context';
import { redactPii } from '../redact-pii.util';

// Docker healthcheck가 10초마다 두드리는 엔드포인트라, 그대로 로그에 남기면 실제 트래픽이
// "핑 잡음"에 묻힙니다. 헬스체크 자체가 실패하는 상황은 Docker의 healthcheck 상태로 이미
// 드러나므로 접근 로그에서는 제외합니다.
const EXCLUDED_PATHS = ['/api/health'];

// 모든 API 요청/응답을 구조화된(JSON) 로그로 남깁니다. 요청 바디는 로그에 남기지 않습니다
// (비밀번호·결제 정보 등이 그대로 실려있을 수 있어 유출 위험이 큼) — method/path/status/
// 처리시간처럼 트래픽 파악에 필요한 메타데이터만 남기고, 그마저도 URL은 PII 마스킹을
// 거칩니다(예: 검색어로 이메일을 넣는 경우 대비).
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const httpContext = context.switchToHttp();
    const request = httpContext.getRequest<Request>();
    const response = httpContext.getResponse<Response>();

    if (EXCLUDED_PATHS.includes(request.path)) {
      return next.handle();
    }

    const startTime = process.hrtime.bigint();

    // 정상 응답과 예외 응답(HttpExceptionFilter가 처리) 둘 다 결국 이 이벤트를 거쳐
    // 클라이언트로 나가므로, 여기 한 곳에서만 기록해도 모든 요청을 빠짐없이 잡을 수
    // 있습니다 — 인터셉터의 next.handle() 성공/실패를 따로 나눠 처리할 필요가 없습니다.
    response.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
      const requestContext = requestContextStorage.getStore();

      logger.info({
        method: request.method,
        path: redactPii(request.originalUrl ?? request.url),
        statusCode: response.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        ip: requestContext?.ipAddress ?? 'unknown',
        correlationId: requestContext?.correlationId ?? 'unknown',
      });
    });

    return next.handle();
  }
}
