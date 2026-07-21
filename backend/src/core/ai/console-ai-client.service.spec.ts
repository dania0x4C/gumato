import { Logger } from '@nestjs/common';
import { ConsoleAiClientService } from './console-ai-client.service';

describe('ConsoleAiClientService', () => {
  it('시스템 프롬프트/사용자 메시지를 로그로 남기고 대체 응답을 반환한다', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = new ConsoleAiClientService();

    const result = await service.complete(
      '시스템 프롬프트',
      [{ role: 'user', content: '사과 얼마예요?' }],
      500,
    );

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('사과 얼마예요?'));
    expect(result.text).toContain('AI 자격증명이 설정되지 않아');
    expect(result.inputTokens).toBe(0);
    expect(result.outputTokens).toBe(0);

    logSpy.mockRestore();
  });
});
