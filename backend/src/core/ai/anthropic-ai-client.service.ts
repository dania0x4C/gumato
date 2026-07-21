import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiClient, AiCompletionResult } from './ai.interface';
import { ConsoleAiClientService } from './console-ai-client.service';
import { redactPii } from '../redact-pii.util';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_API_VERSION = '2023-06-01';

interface AnthropicContentBlock {
  type: string;
  text?: string;
}

interface AnthropicMessagesResponse {
  content: AnthropicContentBlock[];
  usage: { input_tokens: number; output_tokens: number };
}

@Injectable()
export class AnthropicAiClientService implements AiClient {
  private readonly logger = new Logger('Ai');

  constructor(
    private readonly configService: ConfigService,
    private readonly fallback: ConsoleAiClientService,
  ) {}

  async complete(
    systemPrompt: string,
    userMessage: string,
    maxTokens: number,
  ): Promise<AiCompletionResult> {
    const apiKey = this.configService.get<string>('ai.anthropicApiKey');
    // 자격증명이 없으면(로컬 개발, 또는 이 브랜치가 아직 main에 머지되지 않은 상태) 콘솔 로그로 대체합니다.
    if (!apiKey) {
      return this.fallback.complete(systemPrompt, userMessage, maxTokens);
    }

    const response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_API_VERSION,
      },
      body: JSON.stringify({
        model: this.configService.get<string>('ai.model'),
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      // 에러 응답에 요청 내용이 그대로 에코될 수 있어 로그에 남기기 전에 가립니다.
      this.logger.error(`Anthropic API 호출 실패 (${response.status}): ${redactPii(body)}`);
      throw new Error('AI 응답 생성에 실패했습니다.');
    }

    const data = (await response.json()) as AnthropicMessagesResponse;
    return {
      text: data.content.find((block) => block.type === 'text')?.text ?? '',
      inputTokens: data.usage.input_tokens,
      outputTokens: data.usage.output_tokens,
    };
  }
}
