export interface AiConfig {
  anthropicApiKey: string;
  // 상품 안내/FAQ 응답처럼 좁은 도메인 과제는 가장 저렴한 소형 모델로 충분합니다.
  // 나중에 필요하면 이 값(ANTHROPIC_MODEL 환경변수)만 바꾸면 됩니다.
  model: string;
  // 하루 최대 AI 호출 횟수(챗봇 + 문의 트리아지 + 답변초안 합산). 예산 폭주 방지용 상한.
  dailyRequestLimit: number;
}

export const aiConfig = (): { ai: AiConfig } => ({
  ai: {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
    model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-4-5-20251001',
    dailyRequestLimit: Number(process.env.AI_DAILY_REQUEST_LIMIT ?? 300),
  },
});
