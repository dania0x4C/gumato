import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CouponService } from './coupon.service';
import { PreviewCouponDto } from './dto/preview-coupon.dto';
import {
  PublicCouponResponseDto,
  toPublicCouponResponseDto,
} from './dto/public-coupon-response.dto';

// 코드 추측 시도(brute force)를 늦추기 위해 별도로 rate limit을 겁니다.
@Controller('api/coupons')
export class CouponController {
  constructor(private readonly couponService: CouponService) {}

  // 체크아웃 화면에서 "지금 쓸 수 있는 쿠폰"을 보여주기 위한 목록입니다. 코드를
  // 이미 알고 있어야만 쓸 수 있던 것과 달리, 여기서 발견하고 바로 적용할 수 있습니다.
  @Get()
  async findAllAvailable(): Promise<PublicCouponResponseDto[]> {
    const coupons = await this.couponService.findAllPubliclyAvailable();
    return coupons.map(toPublicCouponResponseDto);
  }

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
