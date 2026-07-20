// answer/answeredAt 컬럼 조합을 매번 해석하지 않도록, 화면/쿼리에서 다루기 쉬운
// 하나의 값으로 묶습니다(재입고 알림 구독 현황의 AdminRestockSubscriptionStatus와 동일한 패턴).
export enum InquiryStatus {
  PENDING = 'PENDING',
  ANSWERED = 'ANSWERED',
}
