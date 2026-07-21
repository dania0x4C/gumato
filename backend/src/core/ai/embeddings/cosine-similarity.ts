// 순수 함수 — 두 벡터가 이미 L2 정규화(길이 1)되어 있다는 전제 하에, 내적만으로
// 코사인 유사도를 계산합니다(정규화된 벡터끼리는 내적 = 코사인 유사도). EmbeddingClient
// 구현체가 embed()에서 normalize: true로 반환하므로 이 전제가 항상 성립합니다.
export function dotProduct(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < length; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}
