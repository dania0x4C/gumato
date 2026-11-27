export interface OrderConfig {
  // 수동 무통장입금(BANK_TRANSFER) 주문의 입금 기한입니다.
  paymentDueHours: number;
  // 입금 기한 이 시간 이내로 남으면 리마인드 문자를 보냅니다.
  paymentReminderLeadHours: number;
  // 주문만 만들고 결제를 시작하지 않은 주문이 재고를 붙잡아두는 시간(분)입니다. 결제를
  // 시작하면 결제수단별 기한(카드: 결제창 유지시간, 가상계좌: 입금기한)으로 다시 잡힙니다.
  checkoutHoldMinutes: number;
}

export const orderConfig = (): { order: OrderConfig } => ({
  order: {
    paymentDueHours: Number(process.env.PAYMENT_DUE_HOURS ?? 24),
    paymentReminderLeadHours: Number(process.env.PAYMENT_REMINDER_LEAD_HOURS ?? 3),
    checkoutHoldMinutes: Number(process.env.ORDER_CHECKOUT_HOLD_MINUTES ?? 30),
  },
});
