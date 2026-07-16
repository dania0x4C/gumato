import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let dataSource: jest.Mocked<Pick<DataSource, 'query'>>;
  let controller: HealthController;

  beforeEach(() => {
    dataSource = { query: jest.fn() };
    controller = new HealthController(dataSource as unknown as DataSource);
  });

  it('DB 연결이 정상이면 ok 상태를 반환한다', async () => {
    dataSource.query.mockResolvedValue([{ 1: 1 }]);

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(dataSource.query).toHaveBeenCalledWith('SELECT 1');
  });

  it('DB 연결이 실패하면 503 예외를 던진다', async () => {
    dataSource.query.mockRejectedValue(new Error('connection refused'));

    await expect(controller.check()).rejects.toThrow(ServiceUnavailableException);
  });
});
