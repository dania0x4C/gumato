export const AI_CLIENT = 'AI_CLIENT';

export interface AiCompletionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiClient {
  // maxTokens는 호출부(챗봇 답변 vs 문의 요약 vs 답변초안)마다 다르게 넘겨서, 호출부에서
  // 직접 비용 상한을 강제합니다.
  complete(
    systemPrompt: string,
    userMessage: string,
    maxTokens: number,
  ): Promise<AiCompletionResult>;
}
