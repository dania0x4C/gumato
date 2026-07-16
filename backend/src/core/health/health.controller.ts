import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface HealthCheckResponse {
  status: 'ok';
  timestamp: string;
}

// Docker healthcheck 및 로드밸런서/오케스트레이터의 liveness probe용 엔드포인트입니다.
@Controller('api/health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  async check(): Promise<HealthCheckResponse> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('데이터베이스 연결에 실패했습니다.');
    }
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
