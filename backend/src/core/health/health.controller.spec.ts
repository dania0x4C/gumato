import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Request } from 'express';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let dataSource: jest.Mocked<Pick<DataSource, 'query'>>;
  let controller: HealthController;

  const buildRequest = (ip = '127.0.0.1'): Request => ({ ip }) as unknown as Request;

  beforeEach(() => {
    dataSource = { query: jest.fn() };
    controller = new HealthController(dataSource as unknown as DataSource);
  });

  it('DB 연결이 정상이면 ok 상태와 인식된 클라이언트 IP를 반환한다', async () => {
    dataSource.query.mockResolvedValue([{ 1: 1 }]);

    const result = await controller.check(buildRequest('203.0.113.10'));

    expect(result.status).toBe('ok');
    expect(result.clientIp).toBe('203.0.113.10');
    expect(dataSource.query).toHaveBeenCalledWith('SELECT 1');
  });

  it('DB 연결이 실패하면 503 예외를 던진다', async () => {
    dataSource.query.mockRejectedValue(new Error('connection refused'));

    await expect(controller.check(buildRequest())).rejects.toThrow(ServiceUnavailableException);
  });
});
