import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import * as Sentry from '@sentry/nestjs';

interface ErrorResponseBody {
  statusCode: number;
  path: string;
  timestamp: string;
  message: string | string[];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const statusCode = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = isHttpException
      ? this.extractMessage(exception)
      : '서버 내부 오류가 발생했습니다.';

    // 400/401/403/404 등은 정상적인 애플리케이션 흐름(검증 실패, 인가 거부 등)이라 노이즈만
    // 커지므로, 예상치 못한 오류(HttpException이 아니거나 5xx)만 Sentry로 보냅니다.
    // SENTRY_DSN이 설정되지 않았으면(로컬 개발 등) Sentry SDK가 아무 것도 하지 않습니다.
    if (!isHttpException || statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      Sentry.captureException(exception);
    }

    const body: ErrorResponseBody = {
      statusCode,
      path: request.url,
      timestamp: new Date().toISOString(),
      message,
    };

    // 예상치 못한 오류(HttpException이 아닌 경우)는 스택 트레이스까지 함께 남깁니다.
    // 그렇지 않으면 로컬 개발처럼 Sentry가 꺼져 있는 환경에서는 "500이 났다"는 사실만
    // 남고 원인을 알 방법이 없습니다.
    if (!isHttpException) {
      this.logger.error(
        `${request.method} ${request.url} -> ${statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.error(`${request.method} ${request.url} -> ${statusCode}`);
    }
    response.status(statusCode).json(body);
  }

  private extractMessage(exception: HttpException): string | string[] {
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    const messageField = (response as { message?: string | string[] }).message;
    return messageField ?? exception.message;
  }
}
