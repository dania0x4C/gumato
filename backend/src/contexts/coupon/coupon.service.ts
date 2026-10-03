import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Coupon } from './domain/coupon.entity';
import { CouponUsage } from './domain/coupon-usage.entity';
import { CouponDiscountType } from './domain/coupon-discount-type.enum';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { AuditLogService } from '../audit-log/audit-log.service';

export interface DiscountPreview {
  coupon: Coupon;
  discountAmount: number;
}

export interface AppliedDiscount extends DiscountPreview {
  // 주문이 저장된 뒤 linkUsageToOrder()로 주문과 연결할 사용 기록입니다.
  usage: CouponUsage;
}

@Injectable()
export class CouponService {
  constructor(
    @InjectRepository(Coupon)
    private readonly couponRepository: Repository<Coupon>,
    @InjectRepository(CouponUsage)
    private readonly couponUsageRepository: Repository<CouponUsage>,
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

  // 지금까지는 쿠폰 코드를 이미 알고 있어야만(마케팅 문자 등 외부 경로) 체크아웃에서
  // 입력할 수 있었고, 사이트 안에서는 어떤 쿠폰이 있는지 전혀 보여주지 않았습니다.
  // 지금 실제로 쓸 수 있는(활성화 + 기간 내 + 전체 한도 미소진) 쿠폰만 공개로 노출합니다.
  // 1인당 한도는 연락처별로 다르게 남을 수 있어(체크아웃 전에는 특정할 수 없음) 이
  // 목록에서는 걸러내지 않고, 실제 적용 시점(previewDiscount/applyCoupon)에 가려집니다.
  async findAllPubliclyAvailable(): Promise<Coupon[]> {
    const now = new Date();
    return this.couponRepository
      .createQueryBuilder('coupon')
      .where('coupon.isActive = :isActive', { isActive: true })
      .andWhere('(coupon.validFrom IS NULL OR coupon.validFrom <= :now)', { now })
      .andWhere('(coupon.validUntil IS NULL OR coupon.validUntil >= :now)', { now })
      .andWhere('(coupon.usageLimit IS NULL OR coupon.usedCount < coupon.usageLimit)')
      .orderBy('coupon.createdAt', 'DESC')
      .getMany();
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
  // identifier(연락처)가 아직 입력되지 않은 시점이면 1인당 한도 체크는 건너뛰고,
  // 최종 확정 시점(applyCoupon)에서 걸러집니다.
  async previewDiscount(
    code: string,
    itemsAmount: number,
    identifier?: string,
  ): Promise<DiscountPreview> {
    const coupon = await this.couponRepository.findOne({ where: { code: code.toUpperCase() } });
    if (!coupon) {
      throw new BadRequestException('존재하지 않는 쿠폰입니다.');
    }
    this.assertUsable(coupon, itemsAmount);
    if (identifier) {
      const usedByIdentifier = await this.couponUsageRepository.count({
        where: { coupon: { id: coupon.id }, identifier },
      });
      this.assertWithinPerUserLimit(coupon, usedByIdentifier);
    }
    return { coupon, discountAmount: this.computeDiscount(coupon, itemsAmount) };
  }

  // 주문 생성 트랜잭션 안에서 호출됩니다. 행 잠금을 걸고 다시 검증한 뒤 사용 횟수를
  // 증가시켜, 한도가 얼마 안 남은 쿠폰을 동시에 여러 명이 써도 한도를 넘기지 않습니다.
  // identifier는 "한 사람"을 식별하는 값으로 recipientPhone을 씁니다(회원/비회원 공통 필수값).
  async applyCoupon(
    code: string,
    itemsAmount: number,
    manager: EntityManager,
    identifier: string,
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

    // 같은 트랜잭션의 행 잠금 덕분에, 동시에 여러 주문이 들어와도 이 카운트는
    // 안전하게 순차적으로 반영됩니다(usedCount 증가와 동일한 보호 범위).
    const usedByIdentifier = await manager.count(CouponUsage, {
      where: { coupon: { id: coupon.id }, identifier },
    });
    this.assertWithinPerUserLimit(coupon, usedByIdentifier);

    const discountAmount = this.computeDiscount(coupon, itemsAmount);
    coupon.usedCount += 1;
    await manager.save(Coupon, coupon);
    const usage = await manager.save(
      CouponUsage,
      manager.create(CouponUsage, { coupon, identifier, order: null }),
    );

    return { coupon, discountAmount, usage };
  }

  // applyCoupon은 주문 저장 전에 호출돼(할인 금액이 주문 금액 계산에 필요) 그 시점엔 주문 ID가
  // 없습니다. 같은 트랜잭션에서 주문을 저장한 직후 사용 기록에 주문을 연결합니다.
  async linkUsageToOrder(
    usage: CouponUsage,
    orderId: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(CouponUsage, { id: usage.id }, { order: { id: orderId } });
  }

  // 주문이 취소되면 그 주문에서 쓴 쿠폰 사용을 되돌립니다(사용 기록 삭제 + 사용 횟수 감소).
  // 주문 취소 트랜잭션 안에서 호출되며, applyCoupon과 같은 쿠폰 행 잠금으로 동시 사용과
  // 순서를 맞춥니다. 연결된 사용 기록이 없으면(쿠폰 미사용 주문, 연결 컬럼 도입 전 주문) 아무것도 하지 않습니다.
  async releaseUsageForOrder(orderId: string, manager: EntityManager): Promise<void> {
    const usage = await manager.findOne(CouponUsage, {
      where: { order: { id: orderId } },
      relations: { coupon: true },
    });
    if (!usage) {
      return;
    }
    const coupon = await manager
      .createQueryBuilder(Coupon, 'coupon')
      .setLock('pessimistic_write')
      .where('coupon.id = :id', { id: usage.coupon.id })
      .getOne();
    await manager.delete(CouponUsage, { id: usage.id });
    if (coupon && coupon.usedCount > 0) {
      coupon.usedCount -= 1;
      await manager.save(Coupon, coupon);
    }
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

  private assertWithinPerUserLimit(coupon: Coupon, usedByIdentifier: number): void {
    if (coupon.perUserLimit !== null && usedByIdentifier >= coupon.perUserLimit) {
      throw new BadRequestException('이 쿠폰의 1인당 사용 한도를 초과했습니다.');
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
