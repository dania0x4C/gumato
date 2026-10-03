import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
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
    // DB 유니크 제약 위반은 서버 장애가 아니라 "이미 있는 데이터" 충돌입니다. 서비스 코드가
    // 먼저 중복을 확인하더라도, 거의 동시에 들어온 두 요청(같은 이메일로 동시 가입 등)은
    // 둘 다 확인을 통과하고 DB 제약에서야 한쪽이 막힙니다. 이걸 500으로 응답하면 사용자는
    // "서버 오류"를 보고 Sentry에는 장애 알림이 쌓이므로 409로 정규화합니다. 제약 이름·SQL
    // 같은 내부 정보는 응답에 싣지 않습니다.
    const isDuplicateKey = !isHttpException && this.isDuplicateKeyError(exception);
    const statusCode = isHttpException
      ? exception.getStatus()
      : isDuplicateKey
        ? HttpStatus.CONFLICT
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = isHttpException
      ? this.extractMessage(exception)
      : isDuplicateKey
        ? '이미 처리되었거나 중복된 요청입니다. 새로고침 후 다시 확인해주세요.'
        : '서버 내부 오류가 발생했습니다.';
    const isUnexpected = !isHttpException && !isDuplicateKey;

    // 400/401/403/404 등은 정상적인 애플리케이션 흐름(검증 실패, 인가 거부 등)이라 노이즈만
    // 커지므로, 예상치 못한 오류(HttpException이 아니거나 5xx)만 Sentry로 보냅니다.
    // SENTRY_DSN이 설정되지 않았으면(로컬 개발 등) Sentry SDK가 아무 것도 하지 않습니다.
    if (isUnexpected || statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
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
    if (isUnexpected) {
      this.logger.error(
        `${request.method} ${request.url} -> ${statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.error(`${request.method} ${request.url} -> ${statusCode}`);
    }
    response.status(statusCode).json(body);
  }

  private isDuplicateKeyError(exception: unknown): boolean {
    if (!(exception instanceof QueryFailedError)) {
      return false;
    }
    const driverError = exception.driverError as { code?: string; errno?: number } | undefined;
    return driverError?.code === 'ER_DUP_ENTRY' || driverError?.errno === 1062;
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
