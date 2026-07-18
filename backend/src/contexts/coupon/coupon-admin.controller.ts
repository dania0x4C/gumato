import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CouponService } from './coupon.service';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { CouponResponseDto, toCouponResponseDto } from './dto/coupon-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/coupons')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class CouponAdminController {
  constructor(private readonly couponService: CouponService) {}

  @Get()
  async findAll(): Promise<CouponResponseDto[]> {
    const coupons = await this.couponService.findAllForAdmin();
    return coupons.map(toCouponResponseDto);
  }

  @Post()
  async create(@Body() dto: CreateCouponDto): Promise<CouponResponseDto> {
    const coupon = await this.couponService.create(dto);
    return toCouponResponseDto(coupon);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateCouponDto): Promise<CouponResponseDto> {
    const coupon = await this.couponService.update(id, dto);
    return toCouponResponseDto(coupon);
  }
}
