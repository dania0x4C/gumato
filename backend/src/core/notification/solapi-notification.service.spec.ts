import { ConfigService } from '@nestjs/config';
import { SolapiNotificationService } from './solapi-notification.service';
import { ConsoleNotificationService } from './console-notification.service';

describe('SolapiNotificationService', () => {
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let fallback: jest.Mocked<Pick<ConsoleNotificationService, 'send'>>;
  let service: SolapiNotificationService;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fallback = { send: jest.fn().mockResolvedValue(undefined) };
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('자격증명이 설정되지 않으면 콘솔 알림으로 대체하고 실제 API는 호출하지 않는다', async () => {
    configService = { get: jest.fn().mockReturnValue('') };
    service = new SolapiNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleNotificationService,
    );

    await service.send('010-1234-5678', '테스트 메시지');

    expect(fallback.send).toHaveBeenCalledWith('010-1234-5678', '테스트 메시지');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('자격증명이 설정되면 솔라피 API를 호출하고 하이픈을 제거해 전송한다', async () => {
    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'notification.solapiApiKey') return 'api-key';
        if (key === 'notification.solapiApiSecret') return 'api-secret';
        if (key === 'notification.solapiSenderPhone') return '02-1234-5678';
        return '';
      }),
    };
    service = new SolapiNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleNotificationService,
    );
    fetchMock.mockResolvedValue({ ok: true });

    await service.send('010-1234-5678', '테스트 메시지');

    expect(fallback.send).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.solapi.com/messages/v4/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: expect.stringContaining('HMAC-SHA256 apiKey=api-key'),
        }),
      }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.message).toEqual({ to: '01012345678', from: '0212345678', text: '테스트 메시지' });
  });

  it('솔라피 API가 실패 응답을 반환하면 예외를 던진다', async () => {
    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'notification.solapiApiKey') return 'api-key';
        if (key === 'notification.solapiApiSecret') return 'api-secret';
        if (key === 'notification.solapiSenderPhone') return '01099998888';
        return '';
      }),
    };
    service = new SolapiNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleNotificationService,
    );
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      text: () => Promise.resolve('bad request'),
    });

    await expect(service.send('010-1234-5678', '테스트 메시지')).rejects.toThrow(
      'SMS 발송에 실패했습니다.',
    );
  });
});
