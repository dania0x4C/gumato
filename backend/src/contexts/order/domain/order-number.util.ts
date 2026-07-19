import { randomBytes } from 'crypto';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 고객이 CS 문의나 비회원 주문조회 때 사용할 수 있는, 사람이 읽기 쉬운 주문번호입니다.
// 예: G20260716-A1B2C3 (실제 고유성은 DB의 unique 제약이 보장합니다)
export function generateOrderNumber(now: Date = new Date()): string {
  // 서버 시스템 타임존(컨테이너는 보통 UTC)과 무관하게 항상 한국시간(KST) 기준 날짜를
  // 씁니다. UTC 자정 전후에 생성된 주문은 CS 응대 시 고객이 말하는 날짜와 어긋날 수 있었습니다.
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const datePart = kst.toISOString().slice(0, 10).replace(/-/g, '');
  // 비회원 주문조회(주문번호+연락처) 인증 요소의 절반을 담당하는 값이라, 예측 가능한
  // Math.random() 대신 암호학적으로 안전한 난수를 씁니다.
  const randomPart = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
  return `G${datePart}-${randomPart}`;
}
