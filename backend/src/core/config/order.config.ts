export interface OrderConfig {
  paymentDueHours: number;
}

export const orderConfig = (): { order: OrderConfig } => ({
  order: {
    paymentDueHours: Number(process.env.PAYMENT_DUE_HOURS ?? 24),
  },
});
