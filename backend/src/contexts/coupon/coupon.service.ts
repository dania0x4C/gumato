import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Coupon } from './domain/coupon.entity';
import { CouponDiscountType } from './domain/coupon-discount-type.enum';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { AuditLogService } from '../audit-log/audit-log.service';

export interface AppliedDiscount {
  coupon: Coupon;
  discountAmount: number;
}

@Injectable()
export class CouponService {
  constructor(
    @InjectRepository(Coupon)
    private readonly couponRepository: Repository<Coupon>,
    private readonly auditLogService: AuditLogService,
  ) {}

  async create(dto: CreateCouponDto, actorEmail: string): Promise<Coupon> {
    const code = dto.code.toUpperCase();
    const existing = await this.couponRepository.findOne({ where: { code } });
    if (existing) {
      throw new BadRequestException('이미 존재하는 쿠폰 코드입니다.');
    }
    const coupon = this.couponRepository.create({
      ...dto,
      code,
      validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
      validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
    });
    const saved = await this.couponRepository.save(coupon);
    // 쿠폰은 할인율/한도를 직접 좌우해 환불 못지않게 금전적으로 민감한데도 지금까지
    // 누가 언제 어떤 쿠폰을 만들었는지 남지 않았습니다. 다른 관리자 작업(상품 변경,
    // 회원 권한 변경 등)과 동일하게 감사로그에 기록합니다.
    await this.auditLogService.record('coupon.create', actorEmail, saved.id, { ...dto });
    return saved;
  }

  async findAllForAdmin(): Promise<Coupon[]> {
    return this.couponRepository.find({ order: { createdAt: 'DESC' } });
  }

  async update(id: string, dto: UpdateCouponDto, actorEmail: string): Promise<Coupon> {
    const coupon = await this.couponRepository.findOne({ where: { id } });
    if (!coupon) {
      throw new NotFoundException('쿠폰을 찾을 수 없습니다.');
    }
    if (dto.code) {
      const normalizedCode = dto.code.toUpperCase();
      const existing = await this.couponRepository.findOne({ where: { code: normalizedCode } });
      if (existing && existing.id !== id) {
        throw new BadRequestException('이미 존재하는 쿠폰 코드입니다.');
      }
    }
    Object.assign(coupon, {
      ...dto,
      ...(dto.code ? { code: dto.code.toUpperCase() } : {}),
      ...(dto.validFrom !== undefined
        ? { validFrom: dto.validFrom ? new Date(dto.validFrom) : null }
        : {}),
      ...(dto.validUntil !== undefined
        ? { validUntil: dto.validUntil ? new Date(dto.validUntil) : null }
        : {}),
    });
    const saved = await this.couponRepository.save(coupon);
    await this.auditLogService.record('coupon.update', actorEmail, id, { ...dto });
    return saved;
  }

  // 체크아웃 화면에서 주문을 실제로 만들기 전에 할인 금액을 미리 보여주기 위한 읽기 전용
  // 검증입니다. 사용 횟수를 소비하지 않으므로, 최종 확정은 반드시 applyCoupon으로 다시
  // 검증해야 합니다(그 사이 한도가 소진되거나 만료될 수 있음).
  async previewDiscount(code: string, itemsAmount: number): Promise<AppliedDiscount> {
    const coupon = await this.couponRepository.findOne({ where: { code: code.toUpperCase() } });
    if (!coupon) {
      throw new BadRequestException('존재하지 않는 쿠폰입니다.');
    }
    this.assertUsable(coupon, itemsAmount);
    return { coupon, discountAmount: this.computeDiscount(coupon, itemsAmount) };
  }

  // 주문 생성 트랜잭션 안에서 호출됩니다. 행 잠금을 걸고 다시 검증한 뒤 사용 횟수를
  // 증가시켜, 한도가 얼마 안 남은 쿠폰을 동시에 여러 명이 써도 한도를 넘기지 않습니다.
  async applyCoupon(
    code: string,
    itemsAmount: number,
    manager: EntityManager,
  ): Promise<AppliedDiscount> {
    const coupon = await manager
      .createQueryBuilder(Coupon, 'coupon')
      .setLock('pessimistic_write')
      .where('coupon.code = :code', { code: code.toUpperCase() })
      .getOne();
    if (!coupon) {
      throw new BadRequestException('존재하지 않는 쿠폰입니다.');
    }
    this.assertUsable(coupon, itemsAmount);

    const discountAmount = this.computeDiscount(coupon, itemsAmount);
    coupon.usedCount += 1;
    await manager.save(Coupon, coupon);

    return { coupon, discountAmount };
  }

  private assertUsable(coupon: Coupon, itemsAmount: number): void {
    if (!coupon.isActive) {
      throw new BadRequestException('사용할 수 없는 쿠폰입니다.');
    }
    const now = new Date();
    if (coupon.validFrom && now < coupon.validFrom) {
      throw new BadRequestException('아직 사용할 수 없는 쿠폰입니다.');
    }
    if (coupon.validUntil && now > coupon.validUntil) {
      throw new BadRequestException('유효기간이 지난 쿠폰입니다.');
    }
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException('쿠폰 사용 한도를 초과했습니다.');
    }
    if (Number(itemsAmount) < Number(coupon.minOrderAmount)) {
      throw new BadRequestException(
        `최소 주문금액 ${Number(coupon.minOrderAmount).toLocaleString()}원 이상 구매 시 사용할 수 있습니다.`,
      );
    }
  }

  private computeDiscount(coupon: Coupon, itemsAmount: number): number {
    if (coupon.discountType === CouponDiscountType.FIXED_AMOUNT) {
      return Math.min(Number(coupon.discountValue), itemsAmount);
    }
    const rawDiscount = Math.floor((itemsAmount * Number(coupon.discountValue)) / 100);
    return coupon.maxDiscountAmount !== null
      ? Math.min(rawDiscount, Number(coupon.maxDiscountAmount))
      : rawDiscount;
  }
}
