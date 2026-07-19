import { Coupon } from '../domain/coupon.entity';
import { CouponDiscountType } from '../domain/coupon-discount-type.enum';

export interface CouponResponseDto {
  id: string;
  code: string;
  description: string | null;
  discountType: CouponDiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  validFrom: Date | null;
  validUntil: Date | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: Date;
}

export const toCouponResponseDto = (coupon: Coupon): CouponResponseDto => ({
  id: coupon.id,
  code: coupon.code,
  description: coupon.description,
  discountType: coupon.discountType,
  discountValue: Number(coupon.discountValue),
  maxDiscountAmount: coupon.maxDiscountAmount !== null ? Number(coupon.maxDiscountAmount) : null,
  minOrderAmount: Number(coupon.minOrderAmount),
  validFrom: coupon.validFrom,
  validUntil: coupon.validUntil,
  usageLimit: coupon.usageLimit,
  perUserLimit: coupon.perUserLimit,
  usedCount: coupon.usedCount,
  isActive: coupon.isActive,
  createdAt: coupon.createdAt,
});
