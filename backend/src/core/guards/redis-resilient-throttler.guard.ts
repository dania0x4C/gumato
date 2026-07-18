import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard, ThrottlerRequest } from '@nestjs/throttler';
import * as Sentry from '@sentry/nestjs';

// ThrottlerGuard는 전역(APP_GUARD)으로 등록되어 있어 모든 요청이 거칩니다. 저장소가 Redis라서
// Redis 장애 시 이 가드에서 예외가 나면 API 전체가 막힙니다. rate limit은 어뷰징 방지를 위한
// 보조 방어선일 뿐 핵심 기능이 아니므로, Redis 저장소 조회 자체가 실패한 경우에는 API가 전부
// 죽는 것보다 rate limit 없이 요청을 통과시키는(fail-open) 쪽을 택합니다.
// (요청이 실제로 rate limit에 걸려 던져지는 ThrottlerException은 정상 동작이라 그대로 전파합니다)
@Injectable()
export class RedisResilientThrottlerGuard extends ThrottlerGuard {
  private readonly rateLimitLogger = new Logger('RateLimit');

  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    try {
      return await super.handleRequest(requestProps);
    } catch (error) {
      if (error instanceof ThrottlerException) {
        throw error;
      }
      this.rateLimitLogger.error(
        `rate limit 저장소(Redis) 조회에 실패해 이번 요청은 제한 없이 통과시킵니다: ${error}`,
      );
      Sentry.captureException(error);
      return true;
    }
  }
}
