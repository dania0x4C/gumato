import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AiReadOnlyConnection } from './ai-read-only-connection';

describe('AiReadOnlyConnection', () => {
  let dataSource: { isInitialized: boolean; initialize: jest.Mock };
  let connection: AiReadOnlyConnection;

  beforeEach(() => {
    dataSource = {
      isInitialized: false,
      initialize: jest.fn().mockImplementation(async () => {
        dataSource.isInitialized = true;
      }),
    };
    connection = new AiReadOnlyConnection(dataSource as unknown as DataSource);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('첫 사용 시점에 한 번만 연결하고, 동시에 들어온 요청은 같은 연결을 기다린다', async () => {
    await Promise.all([connection.ensureConnected(), connection.ensureConnected()]);
    await connection.ensureConnected();

    expect(dataSource.initialize).toHaveBeenCalledTimes(1);
  });

  it('연결에 실패하면 503으로 거절하고, 잠시 동안은 재시도하지 않는다', async () => {
    dataSource.initialize.mockRejectedValue(new Error("Access denied for user 'gumato_ai_ro'"));

    await expect(connection.ensureConnected()).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(connection.ensureConnected()).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(dataSource.initialize).toHaveBeenCalledTimes(1);
  });

  it('재시도 대기 시간이 지나면 다시 연결을 시도한다(운영자가 계정을 만든 뒤 재시작 없이 복구)', async () => {
    jest.useFakeTimers({ now: 0 });
    dataSource.initialize.mockRejectedValueOnce(new Error('Access denied'));
    await expect(connection.ensureConnected()).rejects.toBeInstanceOf(ServiceUnavailableException);

    jest.setSystemTime(60_001);
    await expect(connection.ensureConnected()).resolves.toBeUndefined();

    expect(dataSource.initialize).toHaveBeenCalledTimes(2);
  });
});
