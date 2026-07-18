import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { CouponService } from './coupon.service';
import { Coupon } from './domain/coupon.entity';
import { CouponDiscountType } from './domain/coupon-discount-type.enum';

describe('CouponService', () => {
  const buildCoupon = (overrides: Partial<Coupon> = {}): Coupon =>
    ({
      id: 'coupon-1',
      code: 'WELCOME10',
      description: null,
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: 10,
      maxDiscountAmount: null,
      minOrderAmount: 0,
      validFrom: null,
      validUntil: null,
      usageLimit: null,
      usedCount: 0,
      isActive: true,
      createdAt: new Date(),
      ...overrides,
    }) as Coupon;

  let couponRepository: jest.Mocked<
    Pick<Repository<Coupon>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let service: CouponService;

  beforeEach(() => {
    couponRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    service = new CouponService(couponRepository as unknown as Repository<Coupon>);
  });

  describe('create', () => {
    it('코드를 대문자로 정규화해서 저장한다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await service.create({
        code: 'welcome10',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 10,
      });

      expect(couponRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'WELCOME10' }),
      );
    });

    it('이미 존재하는 코드면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon());

      await expect(
        service.create({
          code: 'WELCOME10',
          discountType: CouponDiscountType.PERCENTAGE,
          discountValue: 10,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('존재하지 않는 쿠폰이면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await expect(service.update('missing', { isActive: false })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('previewDiscount / applyCoupon 공통 검증', () => {
    it('존재하지 않는 코드는 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await expect(service.previewDiscount('NOPE', 10000)).rejects.toThrow(BadRequestException);
    });

    it('비활성화된 쿠폰은 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon({ isActive: false }));

      await expect(service.previewDiscount('WELCOME10', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('시작일 이전이면 거부한다', async () => {
      const future = new Date(Date.now() + 60 * 60 * 1000);
      couponRepository.findOne.mockResolvedValue(buildCoupon({ validFrom: future }));

      await expect(service.previewDiscount('WELCOME10', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('종료일 이후면 거부한다', async () => {
      const past = new Date(Date.now() - 60 * 60 * 1000);
      couponRepository.findOne.mockResolvedValue(buildCoupon({ validUntil: past }));

      await expect(service.previewDiscount('WELCOME10', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('사용 한도를 채웠으면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon({ usageLimit: 5, usedCount: 5 }));

      await expect(service.previewDiscount('WELCOME10', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('최소 주문금액 미달이면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon({ minOrderAmount: 20000 }));

      await expect(service.previewDiscount('WELCOME10', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('할인 금액 계산', () => {
    it('PERCENTAGE 쿠폰은 상품 금액에 비례해 할인하고, 소수점은 버림한다', async () => {
      couponRepository.findOne.mockResolvedValue(
        buildCoupon({ discountType: CouponDiscountType.PERCENTAGE, discountValue: 15 }),
      );

      const { discountAmount } = await service.previewDiscount('WELCOME10', 9999);

      // 9999 * 15% = 1499.85 -> 1499
      expect(discountAmount).toBe(1499);
    });

    it('PERCENTAGE 쿠폰은 maxDiscountAmount를 넘지 않는다', async () => {
      couponRepository.findOne.mockResolvedValue(
        buildCoupon({
          discountType: CouponDiscountType.PERCENTAGE,
          discountValue: 50,
          maxDiscountAmount: 2000,
        }),
      );

      const { discountAmount } = await service.previewDiscount('WELCOME10', 10000);

      expect(discountAmount).toBe(2000);
    });

    it('FIXED_AMOUNT 쿠폰은 상품 금액을 넘는 할인을 주지 않는다', async () => {
      couponRepository.findOne.mockResolvedValue(
        buildCoupon({ discountType: CouponDiscountType.FIXED_AMOUNT, discountValue: 5000 }),
      );

      const { discountAmount } = await service.previewDiscount('WELCOME10', 3000);

      expect(discountAmount).toBe(3000);
    });
  });

  describe('applyCoupon', () => {
    it('행 잠금으로 다시 조회해서 검증하고, 사용 횟수를 늘린다', async () => {
      const coupon = buildCoupon({
        discountType: CouponDiscountType.FIXED_AMOUNT,
        discountValue: 1000,
        usedCount: 2,
      });
      const queryBuilderMock = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(coupon),
      };
      const managerMock = {
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      } as unknown as EntityManager;

      const result = await service.applyCoupon('welcome10', 10000, managerMock);

      expect(queryBuilderMock.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(result.discountAmount).toBe(1000);
      expect(coupon.usedCount).toBe(3);
      expect(managerMock.save).toHaveBeenCalledWith(Coupon, coupon);
    });
  });
});
