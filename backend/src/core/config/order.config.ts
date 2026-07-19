export interface OrderConfig {
  paymentDueHours: number;
  // 입금 기한 이 시간 이내로 남으면 리마인드 문자를 보냅니다.
  paymentReminderLeadHours: number;
}

export const orderConfig = (): { order: OrderConfig } => ({
  order: {
    paymentDueHours: Number(process.env.PAYMENT_DUE_HOURS ?? 24),
    paymentReminderLeadHours: Number(process.env.PAYMENT_REMINDER_LEAD_HOURS ?? 3),
  },
});
