import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { JobHeartbeatService } from '../../application/job-heartbeat.service';

// 결제 정기 작업(미입금 정리·환불 확인·대사)이 살아있는지 외부 모니터링(UptimeRobot 등)이
// 확인하는 엔드포인트입니다. 멈췄으면 503을 돌려줍니다. Docker 헬스체크(/api/health)와 분리해
// 둬서, 정기 작업 문제로 컨테이너가 비정상 판정되지는 않습니다.
@Controller('api/health/payments')
export class PaymentHealthController {
  constructor(private readonly heartbeat: JobHeartbeatService) {}

  @Get()
  @SkipThrottle()
  check(): { status: 'ok'; lastSuccessAt: Date | null } {
    const snapshot = this.heartbeat.snapshot();
    if (snapshot.stale) {
      throw new ServiceUnavailableException('결제 정기 작업이 15분 넘게 성공하지 못했습니다.');
    }
    return { status: 'ok', lastSuccessAt: snapshot.lastSuccessAt };
  }
}
