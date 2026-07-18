import { ConfigService } from '@nestjs/config';
import { KakaoAlimtalkNotificationService } from './kakao-alimtalk-notification.service';
import { SolapiNotificationService } from './solapi-notification.service';

describe('KakaoAlimtalkNotificationService', () => {
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let fallback: jest.Mocked<Pick<SolapiNotificationService, 'send'>>;
  let service: KakaoAlimtalkNotificationService;
  let fetchMock: jest.Mock;

  const CONFIG: Record<string, string> = {
    'notification.solapiApiKey': 'api-key',
    'notification.solapiApiSecret': 'api-secret',
    'notification.solapiSenderPhone': '010-1111-2222',
    'notification.solapiKakaoPfId': 'pf-id',
    'notification.solapiKakaoTemplateId': 'template-id',
    'notification.solapiKakaoVariableName': 'message',
  };

  const buildConfigService = (
    overrides: Record<string, string> = {},
  ): jest.Mocked<Pick<ConfigService, 'get'>> => {
    const values = { ...CONFIG, ...overrides };
    return { get: jest.fn().mockImplementation((key: string) => values[key] ?? '') };
  };

  beforeEach(() => {
    fallback = { send: jest.fn().mockResolvedValue(undefined) };
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('발신프로필(pfId)이 설정되지 않으면 SMS로 대체하고 실제 API는 호출하지 않는다', async () => {
    configService = buildConfigService({ 'notification.solapiKakaoPfId': '' });
    service = new KakaoAlimtalkNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as SolapiNotificationService,
    );

    await service.send('010-1234-5678', '재입고 알림 메시지');

    expect(fallback.send).toHaveBeenCalledWith('010-1234-5678', '재입고 알림 메시지');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('템플릿 ID가 설정되지 않으면 SMS로 대체한다', async () => {
    configService = buildConfigService({ 'notification.solapiKakaoTemplateId': '' });
    service = new KakaoAlimtalkNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as SolapiNotificationService,
    );

    await service.send('010-1234-5678', '재입고 알림 메시지');

    expect(fallback.send).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('모든 설정이 있으면 솔라피 알림톡 API를 kakaoOptions와 함께 호출한다', async () => {
    configService = buildConfigService();
    service = new KakaoAlimtalkNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as SolapiNotificationService,
    );
    fetchMock.mockResolvedValue({ ok: true });

    await service.send('010-1234-5678', '재입고 알림 메시지');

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
    expect(body.message).toEqual({
      to: '01012345678',
      from: '01011112222',
      kakaoOptions: {
        pfId: 'pf-id',
        templateId: 'template-id',
        variables: { '#{message}': '재입고 알림 메시지' },
        disableSms: false,
      },
    });
  });

  it('솔라피 API가 실패 응답을 반환하면 예외를 던지고 SMS로 대체하지 않는다', async () => {
    configService = buildConfigService();
    service = new KakaoAlimtalkNotificationService(
      configService as unknown as ConfigService,
      fallback as unknown as SolapiNotificationService,
    );
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      text: () => Promise.resolve('bad request'),
    });

    await expect(service.send('010-1234-5678', '재입고 알림 메시지')).rejects.toThrow(
      '카카오 알림톡 발송에 실패했습니다.',
    );
    expect(fallback.send).not.toHaveBeenCalled();
  });
});
