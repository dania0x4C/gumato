import { Controller, Get, Req, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Request } from 'express';

export interface HealthCheckResponse {
  status: 'ok';
  timestamp: string;
  clientIp: string;
}

// Docker healthcheck 및 로드밸런서/오케스트레이터의 liveness probe용 엔드포인트입니다.
@Controller('api/health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  async check(@Req() req: Request): Promise<HealthCheckResponse> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('데이터베이스 연결에 실패했습니다.');
    }
    // 리버스 프록시(Caddy 등) 뒤에 배포한 직후, TRUST_PROXY가 실제로 반영됐는지(방문자마다
    // 다른 IP로 보이는지, 아니면 프록시의 내부 IP 하나로 뭉뚱그려지는지) 눈으로 확인하는 용도입니다.
    // TRUST_PROXY가 꺼진 채 배포하면 로그인/가입 rate limit이 전체 방문자 합산으로 적용되어
    // 트래픽이 몰리는 순간 조용히 막히는데, 이 값이 그 증상을 배포 직후 바로 드러내 줍니다.
    return { status: 'ok', timestamp: new Date().toISOString(), clientIp: req.ip ?? 'unknown' };
  }
}
