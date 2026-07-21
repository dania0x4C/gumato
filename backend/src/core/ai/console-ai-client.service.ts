import { Injectable, Logger } from '@nestjs/common';
import { AiClient, AiCompletionResult } from './ai.interface';

// TODO: 실제 AI API 연동 시 이 클래스 대신 새 구현체를 AI_CLIENT로 등록하세요.
@Injectable()
export class ConsoleAiClientService implements AiClient {
  private readonly logger = new Logger('Ai');

  async complete(
    systemPrompt: string,
    userMessage: string,
    _maxTokens: number,
  ): Promise<AiCompletionResult> {
    this.logger.log(
      `[AI 호출 예정] system="${systemPrompt.slice(0, 80)}..." user="${userMessage}"`,
    );
    return {
      text: '(AI 자격증명이 설정되지 않아 실제 응답 대신 이 메시지가 표시됩니다.)',
      inputTokens: 0,
      outputTokens: 0,
    };
  }
}
