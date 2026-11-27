export interface PaymentConfig {
  // 토스페이먼츠 시크릿 키(API 개별 연동 키의 test_sk_/live_sk_). 서버 사이드에서만
  // 사용하며 절대 프론트에 노출하지 않습니다. 비어있으면 토스 결제(카드/가상계좌)가 꺼집니다.
  tossSecretKey: string;
  // 토스 API 호출 타임아웃(ms). 응답이 없을 때 무한정 기다리면 요청 스레드와 DB 커넥션이
  // 묶이므로 끊고, 결과는 결제 조회 API로 다시 확인합니다.
  tossTimeoutMs: number;
  // 토스 API 주소입니다. 운영은 기본값 그대로 쓰고, 로컬/스테이징에서 모의 서버로 흐름 전체를
  // 점검할 때만 바꿉니다.
  tossApiBaseUrl: string;
  // 관리자가 통장을 직접 보고 확인하던 수동 무통장입금입니다. 가상계좌(자동 입금확인)로
  // 대체했으므로 기본값은 꺼둡니다. 이미 접수된 무통장입금 주문의 확인/환불은 계속 됩니다.
  bankTransferEnabled: boolean;
  // 가상계좌 입금 유효시간(시간). 이 시간 안에 입금하지 않으면 주문이 자동 취소됩니다.
  virtualAccountValidHours: number;
  // 카드 결제창을 연 뒤 재고를 붙잡아두는 시간(분). 토스 결제 세션(10분)보다 넉넉하게 둡니다.
  cardPaymentHoldMinutes: number;
}

export const paymentConfig = (): { payment: PaymentConfig } => ({
  payment: {
    tossSecretKey: process.env.TOSS_SECRET_KEY ?? '',
    tossTimeoutMs: Number(process.env.TOSS_TIMEOUT_MS ?? 20_000),
    tossApiBaseUrl: process.env.TOSS_API_BASE_URL || 'https://api.tosspayments.com',
    bankTransferEnabled: process.env.BANK_TRANSFER_ENABLED === 'true',
    virtualAccountValidHours: Number(process.env.VIRTUAL_ACCOUNT_VALID_HOURS ?? 24),
    cardPaymentHoldMinutes: Number(process.env.CARD_PAYMENT_HOLD_MINUTES ?? 30),
  },
});
