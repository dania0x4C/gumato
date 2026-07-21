export const AI_CLIENT = 'AI_CLIENT';

export interface AiCompletionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiClient {
  // 이전 대화 턴을 messages 배열로 함께 넘겨야 챗봇이 문맥을 기억합니다(단발성 호출은
  // 배열에 user 메시지 하나만 담아 넘기면 됨). maxTokens는 호출부(챗봇 답변 vs 문의 요약
  // vs 답변초안)마다 다르게 넘겨서, 호출부에서 직접 비용 상한을 강제합니다.
  complete(
    systemPrompt: string,
    messages: AiMessage[],
    maxTokens: number,
  ): Promise<AiCompletionResult>;

  // complete()의 스트리밍 버전 — 토큰이 생성되는 대로 문자열 조각(delta)을 yield하고,
  // 스트림이 끝나면(제너레이터가 done:true가 되는 시점) 최종 결과(전체 텍스트+토큰 사용량)를
  // return합니다. 채팅 UI처럼 사용자가 실시간으로 답변이 타이핑되는 걸 보고 싶을 때
  // 씁니다(eval/문의 트리아지처럼 결과만 필요한 내부 호출은 complete()를 그대로 씁니다).
  stream(
    systemPrompt: string,
    messages: AiMessage[],
    maxTokens: number,
  ): AsyncGenerator<string, AiCompletionResult, void>;
}
