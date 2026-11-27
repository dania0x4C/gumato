import { randomUUID } from 'crypto';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

// 정기 작업을 서버 여러 대에서 동시에 돌리지 않기 위한 Redis 잠금입니다(SET NX PX).
// 지금은 서버가 한 대라 없어도 데이터는 안전하지만(행 잠금·멱등 처리), 확장했을 때 토스 호출이
// 대수만큼 중복되는 것을 막습니다. Redis에 문제가 있으면 잠금 없이 진행합니다(fail-open) —
// 한 대 운영에서는 그게 맞고, 정기 작업이 아예 멈추는 것보다 낫습니다.
@Injectable()
export class JobLockService implements OnModuleDestroy {
  private readonly logger = new Logger(JobLockService.name);
  private readonly redis: Redis;

  constructor(configService: ConfigService) {
    this.redis = new Redis({
      host: configService.get<string>('redis.host'),
      port: configService.get<number>('redis.port'),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
    });
    // 연결 오류는 acquire()에서 처리하므로, 이벤트 미처리 경고만 막습니다.
    this.redis.on('error', () => undefined);
  }

  // 잠금을 잡으면 해제 함수를, 다른 서버가 이미 잡고 있으면 null을 돌려줍니다.
  async acquire(name: string, ttlMs: number): Promise<(() => Promise<void>) | null> {
    const key = `gumato:job-lock:${name}`;
    const token = randomUUID();
    try {
      if (this.redis.status === 'wait' || this.redis.status === 'end') {
        await this.redis.connect();
      }
      const result = await this.redis.set(key, token, 'PX', ttlMs, 'NX');
      if (result !== 'OK') {
        return null;
      }
      return async () => {
        // 내가 잡은 잠금일 때만 지웁니다(작업이 TTL을 넘겨 다른 서버가 새로 잡았을 수 있음).
        await this.redis
          .eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            key,
            token,
          )
          .catch(() => undefined);
      };
    } catch (error) {
      this.logger.warn(`작업 잠금(${name})을 확인하지 못해 잠금 없이 진행합니다: ${String(error)}`);
      return async () => undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.redis.disconnect();
  }
}
