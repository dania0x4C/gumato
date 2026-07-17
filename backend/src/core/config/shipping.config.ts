export interface ShippingConfig {
  fee: number;
  freeThreshold: number;
}

export const shippingConfig = (): { shipping: ShippingConfig } => ({
  shipping: {
    fee: Number(process.env.SHIPPING_FEE ?? 3000),
    // 상품 금액(배송비 제외) 합계가 이 금액 이상이면 배송비가 무료입니다.
    freeThreshold: Number(process.env.FREE_SHIPPING_THRESHOLD ?? 30000),
  },
});
