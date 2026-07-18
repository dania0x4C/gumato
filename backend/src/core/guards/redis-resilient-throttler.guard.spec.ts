import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as Sentry from '@sentry/nestjs';
import { RedisResilientThrottlerGuard } from './redis-resilient-throttler.guard';

jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn() }));

describe('RedisResilientThrottlerGuard', () => {
  let storageService: { increment: jest.Mock };
  let guard: RedisResilientThrottlerGuard;

  const throttler = { name: 'default', ttl: 60_000, limit: 60 };
  const options = { throttlers: [throttler] };

  const buildContext = (): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ ip: '127.0.0.1', headers: {} }),
        getResponse: () => ({ header: jest.fn() }),
      }),
    }) as unknown as ExecutionContext;

  const buildRequestProps = () => ({
    context: buildContext(),
    limit: throttler.limit,
    ttl: throttler.ttl,
    throttler,
    blockDuration: throttler.ttl,
    getTracker: async (req: { ip: string }) => req.ip,
    generateKey: (_ctx: unknown, suffix: string, name: string) => `${name}-${suffix}`,
  });

  beforeEach(async () => {
    storageService = { increment: jest.fn() };
    guard = new RedisResilientThrottlerGuard(
      options as never,
      storageService as never,
      new Reflector(),
    );
    await guard.onModuleInit();
    (Sentry.captureException as jest.Mock).mockClear();
  });

  it('저장소 조회가 정상이면 평소대로 통과 여부를 반환한다', async () => {
    storageService.increment.mockResolvedValue({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });

    const result = await (
      guard as never as { handleRequest: (p: unknown) => Promise<boolean> }
    ).handleRequest(buildRequestProps());

    expect(result).toBe(true);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('실제로 rate limit에 걸린 경우(ThrottlerException)는 fail-open으로 삼키지 않고 그대로 던진다', async () => {
    storageService.increment.mockResolvedValue({
      totalHits: 61,
      timeToExpire: 60,
      isBlocked: true,
      timeToBlockExpire: 60,
    });

    await expect(
      (guard as never as { handleRequest: (p: unknown) => Promise<boolean> }).handleRequest(
        buildRequestProps(),
      ),
    ).rejects.toThrow();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('Redis 저장소 조회 자체가 실패하면 요청을 통과시키고(fail-open) Sentry로 보고한다', async () => {
    const redisError = new Error('connect ECONNREFUSED');
    storageService.increment.mockRejectedValue(redisError);

    const result = await (
      guard as never as { handleRequest: (p: unknown) => Promise<boolean> }
    ).handleRequest(buildRequestProps());

    expect(result).toBe(true);
    expect(Sentry.captureException).toHaveBeenCalledWith(redisError);
  });
});
