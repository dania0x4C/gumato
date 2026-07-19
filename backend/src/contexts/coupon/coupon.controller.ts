import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CouponService } from './coupon.service';
import { PreviewCouponDto } from './dto/preview-coupon.dto';

// 코드 추측 시도(brute force)를 늦추기 위해 별도로 rate limit을 겁니다.
@Controller('api/coupons')
export class CouponController {
  constructor(private readonly couponService: CouponService) {}

  @Post('preview')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async preview(
    @Body() dto: PreviewCouponDto,
  ): Promise<{ discountAmount: number; description: string | null }> {
    const { coupon, discountAmount } = await this.couponService.previewDiscount(
      dto.code,
      dto.itemsAmount,
      dto.recipientPhone,
    );
    return { discountAmount, description: coupon.description };
  }
}
