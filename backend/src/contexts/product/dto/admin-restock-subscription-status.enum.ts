// 재입고 알림 신청의 진행 상태입니다. verifiedAt/notified 두 컬럼 조합을 관리자가
// 매번 해석하지 않도록, 화면/쿼리에서 다루기 쉬운 하나의 값으로 묶었습니다.
export enum AdminRestockSubscriptionStatus {
  // 연락처 소유 확인(이메일/문자 링크 클릭) 전 — 알림 발송 대상이 아닙니다.
  UNVERIFIED = 'UNVERIFIED',
  // 확인은 됐고 아직 재입고를 기다리는 중입니다.
  PENDING = 'PENDING',
  // 재입고돼서 이미 알림을 보냈습니다.
  NOTIFIED = 'NOTIFIED',
}
