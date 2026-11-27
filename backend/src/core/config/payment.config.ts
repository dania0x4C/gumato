export interface PaymentConfig {
  // 나이스페이먼츠 개발정보의 클라이언트 키(Server 승인 방식)와 시크릿 키(Basic 인증 방식)입니다.
  // 시크릿 키는 서버에서만 쓰며 프론트에 노출하지 않습니다(클라이언트 키는 결제 시작 응답으로
  // 내려줍니다). 둘 중 하나라도 비어있으면 온라인 결제(카드/가상계좌)가 꺼집니다.
  nicepayClientId: string;
  nicepaySecretKey: string;
  // sandbox(테스트 상점, 실제 결제 없음) 또는 production(운영 상점)
  nicepayEnv: 'sandbox' | 'production';
  // 나이스페이 API 호출 타임아웃(ms). 응답이 없으면 끊고 결과는 거래 조회로 다시 확인합니다.
  nicepayTimeoutMs: number;
  // API 주소를 직접 지정할 때만 씁니다(로컬 모의 서버 점검용). 비우면 nicepayEnv로 정합니다.
  nicepayApiBaseUrl: string;
  // 가상계좌 예금주로 표시될 이름(상호명)입니다.
  vbankHolder: string;
  // 관리자가 통장을 직접 보고 확인하던 수동 무통장입금입니다. 가상계좌(자동 입금확인)로
  // 대체했으므로 기본값은 꺼둡니다. 이미 접수된 무통장입금 주문의 확인/환불은 계속 됩니다.
  bankTransferEnabled: boolean;
  // 가상계좌 입금 유효시간(시간). 이 시간 안에 입금하지 않으면 주문이 자동 취소됩니다.
  virtualAccountValidHours: number;
  // 카드 결제창을 연 뒤 재고를 붙잡아두는 시간(분). 결제창 인증 시간보다 넉넉하게 둡니다.
  cardPaymentHoldMinutes: number;
  // 운영(공개 배포)에서 샌드박스 키를 쓰면 돈 없이 결제완료가 되므로 기본적으로 막습니다.
  // 스테이징처럼 의도적으로 운영 빌드에 테스트 키를 쓰는 경우에만 true로 둡니다.
  allowTestKeysInProduction: boolean;
  // 결제·취소 요청에 면세 금액(taxFreeAmt)을 결제 금액 전체로 함께 보냅니다. 전 품목이 면세
  // (미가공 농산물)인데 나이스페이 계약이 "면세 전용"이 아닌 경우 true로 둡니다.
  sendTaxFreeAmount: boolean;
  // 결제 이상(취소된 주문에 입금, 입금 취소 등) 알림을 문자로 받을 관리자 휴대폰 번호(쉼표 구분)
  adminAlertPhones: string[];
}

export const paymentConfig = (): { payment: PaymentConfig } => ({
  payment: {
    nicepayClientId: (process.env.NICEPAY_CLIENT_ID ?? '').trim(),
    nicepaySecretKey: (process.env.NICEPAY_SECRET_KEY ?? '').trim(),
    nicepayEnv: process.env.NICEPAY_ENV === 'production' ? 'production' : 'sandbox',
    nicepayTimeoutMs: Number(process.env.NICEPAY_TIMEOUT_MS ?? 20_000),
    nicepayApiBaseUrl: process.env.NICEPAY_API_BASE_URL ?? '',
    vbankHolder: process.env.NICEPAY_VBANK_HOLDER || 'Gumato',
    bankTransferEnabled: process.env.BANK_TRANSFER_ENABLED === 'true',
    virtualAccountValidHours: Number(process.env.VIRTUAL_ACCOUNT_VALID_HOURS ?? 24),
    cardPaymentHoldMinutes: Number(process.env.CARD_PAYMENT_HOLD_MINUTES ?? 30),
    allowTestKeysInProduction: process.env.ALLOW_TEST_PAYMENT_KEYS === 'true',
    sendTaxFreeAmount: process.env.NICEPAY_SEND_TAX_FREE_AMOUNT === 'true',
    adminAlertPhones: (process.env.ADMIN_ALERT_PHONES ?? '')
      .split(',')
      .map((phone) => phone.trim())
      .filter(Boolean),
  },
});
