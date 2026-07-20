import { Coupon } from '../domain/coupon.entity';
import { CouponDiscountType } from '../domain/coupon-discount-type.enum';

// 관리자용 CouponResponseDto와 달리, 사용 현황(usedCount)이나 1인당 한도처럼 고객에게
// 불필요하거나 내부 운영 정보에 가까운 값은 빼고 "지금 쓸 수 있는지/얼마나 할인되는지"에
// 필요한 값만 공개합니다.
export interface PublicCouponResponseDto {
  code: string;
  description: string | null;
  discountType: CouponDiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  validUntil: Date | null;
}

export const toPublicCouponResponseDto = (coupon: Coupon): PublicCouponResponseDto => ({
  code: coupon.code,
  description: coupon.description,
  discountType: coupon.discountType,
  discountValue: Number(coupon.discountValue),
  maxDiscountAmount: coupon.maxDiscountAmount !== null ? Number(coupon.maxDiscountAmount) : null,
  minOrderAmount: Number(coupon.minOrderAmount),
  validUntil: coupon.validUntil,
});
