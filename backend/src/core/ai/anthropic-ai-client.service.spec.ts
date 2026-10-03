import { ConfigService } from '@nestjs/config';
import { AnthropicAiClientService } from './anthropic-ai-client.service';
import { ConsoleAiClientService } from './console-ai-client.service';

// SSE data 프레임 목록을 받아 fetch의 response.body 자리에 넣을 수 있는 ReadableStream을
// 만듭니다. 프레임을 여러 개의 read() 청크로 흩뿌려서, 실제 네트워크처럼 한 프레임이
// 청크 경계에서 잘려도 파싱이 버퍼링으로 정상 처리되는지까지 함께 검증합니다.
function createSseBody(frames: string[]): ReadableStream<Uint8Array> {
  const fullText = frames.map((frame) => `${frame}\n\n`).join('');
  const encoder = new TextEncoder();
  const bytes = encoder.encode(fullText);
  const midpoint = Math.floor(bytes.length / 2);
  const chunks = [bytes.slice(0, midpoint), bytes.slice(midpoint)];

  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

const collectStream = async <T, R>(
  generator: AsyncGenerator<T, R, void>,
): Promise<{ chunks: T[]; result: R }> => {
  const chunks: T[] = [];
  let next = await generator.next();
  while (!next.done) {
    chunks.push(next.value);
    next = await generator.next();
  }
  return { chunks, result: next.value };
};

describe('AnthropicAiClientService', () => {
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let fallback: jest.Mocked<Pick<ConsoleAiClientService, 'complete' | 'stream'>>;
  let fetchMock: jest.Mock;
  let service: AnthropicAiClientService;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    configService = { get: jest.fn() };
    fallback = {
      complete: jest.fn().mockResolvedValue({ text: '콘솔 대체', inputTokens: 0, outputTokens: 0 }),
      // eslint-disable-next-line @typescript-eslint/require-await
      stream: jest.fn().mockImplementation(async function* () {
        yield '콘솔 대체';
        return { text: '콘솔 대체', inputTokens: 0, outputTokens: 0 };
      }),
    };

    service = new AnthropicAiClientService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleAiClientService,
    );
  });

  it('API 키가 없으면 콘솔 폴백으로 대체한다', async () => {
    configService.get.mockReturnValue('');
    const messages = [{ role: 'user' as const, content: '질문' }];

    const result = await service.complete('시스템', messages, 500);

    expect(fallback.complete).toHaveBeenCalledWith('시스템', messages, 500);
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

    const result = await service.complete(
      '시스템 프롬프트',
      [
        { role: 'user', content: '배송비 얼마예요?' },
        { role: 'assistant', content: '기준 금액 이상이면 무료배송입니다.' },
        { role: 'user', content: '사과 얼마예요?' },
      ],
      500,
    );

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
      messages: [
        { role: 'user', content: '배송비 얼마예요?' },
        { role: 'assistant', content: '기준 금액 이상이면 무료배송입니다.' },
        { role: 'user', content: '사과 얼마예요?' },
      ],
    });
    expect(result).toEqual({ text: '사과는 5000원입니다.', inputTokens: 120, outputTokens: 30 });
  });

  it('API 호출이 인증 오류(401) 등 재시도해도 소용없는 이유로 실패하면 재시도 없이 즉시 실패한다', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'ai.anthropicApiKey' ? 'test-key' : '',
    );
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve('invalid key'),
    });

    await expect(
      service.complete('시스템', [{ role: 'user', content: '질문' }], 500),
    ).rejects.toThrow('AI 응답 생성에 실패했습니다.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('429(rate limit)처럼 일시적인 오류는 재시도해서 성공하면 정상 응답을 반환한다', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'ai.anthropicApiKey' ? 'test-key' : '',
    );
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: () => Promise.resolve('rate limited'),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            content: [{ type: 'text', text: '재시도 후 성공' }],
            usage: { input_tokens: 10, output_tokens: 5 },
          }),
      });

    const result = await service.complete('시스템', [{ role: 'user', content: '질문' }], 500);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.text).toBe('재시도 후 성공');
  });

  it('일시적 오류가 최대 재시도 횟수를 넘도록 계속되면 결국 실패한다', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'ai.anthropicApiKey' ? 'test-key' : '',
    );
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      text: () => Promise.resolve('service unavailable'),
    });

    await expect(
      service.complete('시스템', [{ role: 'user', content: '질문' }], 500),
    ).rejects.toThrow('AI 응답 생성에 실패했습니다.');
    // 최초 시도 1회 + 재시도 2회 = 총 3회
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  describe('stream', () => {
    it('API 키가 없으면 콘솔 폴백을 스트리밍한다', async () => {
      configService.get.mockReturnValue('');

      const { chunks, result } = await collectStream(
        service.stream('시스템', [{ role: 'user', content: '질문' }], 500),
      );

      expect(fallback.stream).toHaveBeenCalledWith(
        '시스템',
        [{ role: 'user', content: '질문' }],
        500,
      );
      expect(chunks).toEqual(['콘솔 대체']);
      expect(result.text).toBe('콘솔 대체');
    });

    it('SSE 프레임을 파싱해서 텍스트 조각을 순서대로 yield하고 최종 토큰 사용량을 반환한다', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'ai.anthropicApiKey' ? 'test-key' : 'claude-haiku-4-5-20251001',
      );
      fetchMock.mockResolvedValue({
        ok: true,
        body: createSseBody([
          'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":50}}}',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"사과는 "}}',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"12,000원입니다."}}',
          'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":20}}',
          'event: message_stop\ndata: {"type":"message_stop"}',
        ]),
      });

      const { chunks, result } = await collectStream(
        service.stream('시스템', [{ role: 'user', content: '사과 얼마예요?' }], 500),
      );

      expect(chunks).toEqual(['사과는 ', '12,000원입니다.']);
      expect(result).toEqual({ text: '사과는 12,000원입니다.', inputTokens: 50, outputTokens: 20 });
    });

    it('스트리밍 요청 자체가 실패하면(응답이 ok가 아니면) 에러를 던진다', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'ai.anthropicApiKey' ? 'test-key' : '',
      );
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        body: null,
        text: () => Promise.resolve('server error'),
      });

      await expect(
        collectStream(service.stream('시스템', [{ role: 'user', content: '질문' }], 500)),
      ).rejects.toThrow('AI 응답 생성에 실패했습니다.');
    });
  });
});
