export interface PaymentConfig {
  // 토스페이먼츠 시크릿 키. 서버 사이드에서만 사용하며 절대 프론트에 노출하지 않습니다.
  tossSecretKey: string;
}

export const paymentConfig = (): { payment: PaymentConfig } => ({
  payment: {
    tossSecretKey: process.env.TOSS_SECRET_KEY ?? '',
  },
});
