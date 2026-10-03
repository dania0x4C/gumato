export const EMBEDDING_CLIENT = 'EMBEDDING_CLIENT';

export interface EmbeddingClient {
  // 정규화된(L2 norm = 1) 벡터를 반환합니다 — 코사인 유사도를 내적(dot product)만으로
  // 계산할 수 있게 해서 검색 시점의 연산을 단순화합니다.
  embed(text: string): Promise<number[]>;
}
