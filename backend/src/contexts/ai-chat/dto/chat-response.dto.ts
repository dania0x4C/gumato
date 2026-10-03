export interface ChatResponseDto {
  // 프론트가 이 답변에 대한 피드백(👍/👎)을 보낼 때 식별자로 사용합니다.
  id: string;
  answer: string;
}
