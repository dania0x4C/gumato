import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiClient, AiCompletionResult, AiMessage } from './ai.interface';
import { ConsoleAiClientService } from './console-ai-client.service';
import { redactPii } from '../redact-pii.util';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_API_VERSION = '2023-06-01';
// Node의 기본 fetch는 타임아웃이 없어서, 네트워크가 끊긴 채로 요청이 걸리면 무한정
// 응답을 기다리게 됩니다(실제로 eval 스크립트에서 한 번 재현됨). 요청 하나가 이 시간을
// 넘기면 명시적으로 실패시켜, 호출부가 무한 대기 대신 에러로 알 수 있게 합니다.
const REQUEST_TIMEOUT_MS = 30_000;
// 이 상태 코드들은 "지금 이 순간 과부하/일시 장애"를 뜻해서 잠시 후 재시도하면 성공할
// 가능성이 있습니다(429 rate limit, 500/502/503 서버 오류, 529 Anthropic 과부하 전용
// 코드). 401(인증)/400(잘못된 요청)처럼 재시도해도 똑같이 실패할 오류는 넣지 않습니다.
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 529]);
const MAX_RETRIES = 2;
const BASE_BACKOFF_MS = 500;

interface AnthropicContentBlock {
  type: string;
  text?: string;
}

interface AnthropicMessagesResponse {
  content: AnthropicContentBlock[];
  usage: { input_tokens: number; output_tokens: number };
}

// 스트리밍 응답의 SSE data: 프레임 하나를 파싱한 결과입니다. type별로 실제 쓰는 필드만
// 골라 느슨하게 정의합니다(Anthropic 공식 스트리밍 이벤트 스펙).
interface AnthropicStreamEvent {
  type: string;
  message?: { usage?: { input_tokens?: number } };
  delta?: { type?: string; text?: string };
  usage?: { output_tokens?: number };
}

class RetryableApiError extends Error {
  constructor(public readonly status: number) {
    super(`Anthropic API 일시적 오류 (${status})`);
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class AnthropicAiClientService implements AiClient {
  private readonly logger = new Logger('Ai');

  constructor(
    private readonly configService: ConfigService,
    private readonly fallback: ConsoleAiClientService,
  ) {}

  async complete(
    systemPrompt: string,
    messages: AiMessage[],
    maxTokens: number,
  ): Promise<AiCompletionResult> {
    const apiKey = this.configService.get<string>('ai.anthropicApiKey');
    // 자격증명이 없으면(로컬 개발, 또는 이 브랜치가 아직 main에 머지되지 않은 상태) 콘솔 로그로 대체합니다.
    if (!apiKey) {
      return this.fallback.complete(systemPrompt, messages, maxTokens);
    }

    // 일시적 장애(과부하/rate limit)에는 지수 백오프로 재시도하고, 그 외 오류(인증 실패,
    // 잘못된 요청 등 재시도해도 똑같이 실패할 오류)는 즉시 실패시킵니다.
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        return await this.callApi(apiKey, systemPrompt, messages, maxTokens);
      } catch (error) {
        const isLastAttempt = attempt === MAX_RETRIES;
        if (!(error instanceof RetryableApiError) || isLastAttempt) {
          throw error instanceof RetryableApiError
            ? new Error('AI 응답 생성에 실패했습니다.')
            : error;
        }
        const backoffMs = BASE_BACKOFF_MS * 2 ** attempt;
        this.logger.warn(
          `Anthropic API 일시적 오류(${error.status}), ${backoffMs}ms 후 재시도 (${attempt + 1}/${MAX_RETRIES})`,
        );
        await sleep(backoffMs);
      }
    }
    // 위 for문은 return 또는 throw로만 빠져나가므로 이 줄에는 도달하지 않습니다.
    throw new Error('AI 응답 생성에 실패했습니다.');
  }

  private async callApi(
    apiKey: string,
    systemPrompt: string,
    messages: AiMessage[],
    maxTokens: number,
  ): Promise<AiCompletionResult> {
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
        // 이전 대화 턴 전체를 그대로 넘겨야 Claude가 문맥(예: "그거 얼마야?"의 "그거")을
        // 이해합니다 — 매 요청을 독립된 단발성 질문으로 취급하면 대화가 이어지지 않습니다.
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const body = await response.text();
      // 에러 응답에 요청 내용이 그대로 에코될 수 있어 로그에 남기기 전에 가립니다.
      this.logger.error(`Anthropic API 호출 실패 (${response.status}): ${redactPii(body)}`);
      if (RETRYABLE_STATUS_CODES.has(response.status)) {
        throw new RetryableApiError(response.status);
      }
      throw new Error('AI 응답 생성에 실패했습니다.');
    }

    const data = (await response.json()) as AnthropicMessagesResponse;
    return {
      text: data.content.find((block) => block.type === 'text')?.text ?? '',
      inputTokens: data.usage.input_tokens,
      outputTokens: data.usage.output_tokens,
    };
  }

  // complete()와 별개 경로입니다 — 재시도(retry)는 일부러 넣지 않았습니다. 스트림 도중
  // 오류가 나면 이미 일부 텍스트가 사용자 화면에 표시된 뒤라, 처음부터 다시 요청을 보내면
  // 답변이 중복되거나 앞뒤가 안 맞게 이어붙는 문제가 생깁니다 — 스트리밍 실패는 그냥
  // 즉시 실패시키고 호출부가 있는 그대로 보여주게 둡니다(fail-fast).
  async *stream(
    systemPrompt: string,
    messages: AiMessage[],
    maxTokens: number,
  ): AsyncGenerator<string, AiCompletionResult, void> {
    const apiKey = this.configService.get<string>('ai.anthropicApiKey');
    if (!apiKey) {
      return yield* this.fallback.stream(systemPrompt, messages, maxTokens);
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
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok || !response.body) {
      const body = response.body ? await response.text() : '(no body)';
      this.logger.error(
        `Anthropic API 스트리밍 호출 실패 (${response.status}): ${redactPii(body)}`,
      );
      throw new Error('AI 응답 생성에 실패했습니다.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let inputTokens = 0;
    let outputTokens = 0;

    // Anthropic 스트리밍 응답은 text/event-stream 형식입니다 — 빈 줄로 구분된 프레임마다
    // "data: {...}" 한 줄이 들어있고, JSON의 type 필드로 이벤트 종류를 구분합니다.
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });

      let frameEnd = buffer.indexOf('\n\n');
      while (frameEnd !== -1) {
        const frame = buffer.slice(0, frameEnd);
        buffer = buffer.slice(frameEnd + 2);

        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) {
            continue;
          }
          const event = JSON.parse(line.slice(5).trim()) as AnthropicStreamEvent;
          if (event.type === 'message_start') {
            inputTokens = event.message?.usage?.input_tokens ?? 0;
          } else if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
            const text = event.delta.text ?? '';
            fullText += text;
            yield text;
          } else if (event.type === 'message_delta') {
            outputTokens = event.usage?.output_tokens ?? outputTokens;
          }
        }

        frameEnd = buffer.indexOf('\n\n');
      }
    }

    return { text: fullText, inputTokens, outputTokens };
  }
}
