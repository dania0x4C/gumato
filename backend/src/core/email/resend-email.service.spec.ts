import { ConfigService } from '@nestjs/config';
import { ResendEmailService } from './resend-email.service';
import { ConsoleEmailService } from './console-email.service';

describe('ResendEmailService', () => {
  let fallback: jest.Mocked<Pick<ConsoleEmailService, 'send'>>;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fallback = { send: jest.fn().mockResolvedValue(undefined) };
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('자격증명이 설정되지 않으면 콘솔 이메일로 대체하고 실제 API는 호출하지 않는다', async () => {
    const configService = { get: jest.fn().mockReturnValue('') };
    const service = new ResendEmailService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleEmailService,
    );

    await service.send('customer@example.com', '제목', '본문');

    expect(fallback.send).toHaveBeenCalledWith('customer@example.com', '제목', '본문');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('자격증명이 설정되면 Resend API를 호출한다', async () => {
    const configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'email.resendApiKey') return 're_test_key';
        if (key === 'email.fromAddress') return 'no-reply@gumato.example';
        return '';
      }),
    };
    const service = new ResendEmailService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleEmailService,
    );
    fetchMock.mockResolvedValue({ ok: true });

    await service.send('customer@example.com', '제목', '본문');

    expect(fallback.send).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer re_test_key' }),
      }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({
      from: 'no-reply@gumato.example',
      to: ['customer@example.com'],
      subject: '제목',
      text: '본문',
    });
  });

  it('Resend API가 실패 응답을 반환하면 예외를 던진다', async () => {
    const configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'email.resendApiKey') return 're_test_key';
        if (key === 'email.fromAddress') return 'no-reply@gumato.example';
        return '';
      }),
    };
    const service = new ResendEmailService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleEmailService,
    );
    fetchMock.mockResolvedValue({ ok: false, status: 422, text: () => Promise.resolve('invalid') });

    await expect(service.send('customer@example.com', '제목', '본문')).rejects.toThrow(
      '이메일 발송에 실패했습니다.',
    );
  });
});
