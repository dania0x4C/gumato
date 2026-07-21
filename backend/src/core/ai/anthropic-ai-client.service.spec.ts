import { ConfigService } from '@nestjs/config';
import { AnthropicAiClientService } from './anthropic-ai-client.service';
import { ConsoleAiClientService } from './console-ai-client.service';

describe('AnthropicAiClientService', () => {
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let fallback: jest.Mocked<Pick<ConsoleAiClientService, 'complete'>>;
  let fetchMock: jest.Mock;
  let service: AnthropicAiClientService;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    configService = { get: jest.fn() };
    fallback = {
      complete: jest.fn().mockResolvedValue({ text: '콘솔 대체', inputTokens: 0, outputTokens: 0 }),
    };

    service = new AnthropicAiClientService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleAiClientService,
    );
  });

  it('API 키가 없으면 콘솔 폴백으로 대체한다', async () => {
    configService.get.mockReturnValue('');

    const result = await service.complete('시스템', '질문', 500);

    expect(fallback.complete).toHaveBeenCalledWith('시스템', '질문', 500);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.text).toBe('콘솔 대체');
  });

  it('API 키가 있으면 Anthropic Messages API를 호출하고 응답을 파싱한다', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'ai.anthropicApiKey') return 'test-key';
      if (key === 'ai.model') return 'claude-haiku-4-5-20251001';
      return undefined;
    });
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          content: [{ type: 'text', text: '사과는 5000원입니다.' }],
          usage: { input_tokens: 120, output_tokens: 30 },
        }),
    });

    const result = await service.complete('시스템 프롬프트', '사과 얼마예요?', 500);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'test-key',
          'anthropic-version': '2023-06-01',
        }),
      }),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);
    expect(body).toEqual({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      system: '시스템 프롬프트',
      messages: [{ role: 'user', content: '사과 얼마예요?' }],
    });
    expect(result).toEqual({ text: '사과는 5000원입니다.', inputTokens: 120, outputTokens: 30 });
  });

  it('API 호출이 실패하면 에러를 던진다', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'ai.anthropicApiKey' ? 'test-key' : '',
    );
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve('invalid key'),
    });

    await expect(service.complete('시스템', '질문', 500)).rejects.toThrow(
      'AI 응답 생성에 실패했습니다.',
    );
  });
});
