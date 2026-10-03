import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { CouponService } from './coupon.service';
import { Coupon } from './domain/coupon.entity';
import { CouponUsage } from './domain/coupon-usage.entity';
import { CouponDiscountType } from './domain/coupon-discount-type.enum';
import { AuditLogService } from '../audit-log/audit-log.service';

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
      perUserLimit: null,
      usedCount: 0,
      isActive: true,
      createdAt: new Date(),
      ...overrides,
    }) as Coupon;

  let couponRepository: jest.Mocked<
    Pick<Repository<Coupon>, 'findOne' | 'find' | 'create' | 'save' | 'createQueryBuilder'>
  >;
  let couponUsageRepository: jest.Mocked<Pick<Repository<CouponUsage>, 'count'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: CouponService;

  beforeEach(() => {
    couponRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'coupon-1', ...value })),
      createQueryBuilder: jest.fn(),
    };
    couponUsageRepository = { count: jest.fn().mockResolvedValue(0) };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    service = new CouponService(
      couponRepository as unknown as Repository<Coupon>,
      couponUsageRepository as unknown as Repository<CouponUsage>,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('create', () => {
    it('코드를 대문자로 정규화해서 저장한다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await service.create(
        {
          code: 'welcome10',
          discountType: CouponDiscountType.PERCENTAGE,
          discountValue: 10,
        },
        'admin@example.com',
      );

      expect(couponRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'WELCOME10' }),
      );
    });

    it('이미 존재하는 코드면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon());

      await expect(
        service.create(
          {
            code: 'WELCOME10',
            discountType: CouponDiscountType.PERCENTAGE,
            discountValue: 10,
          },
          'admin@example.com',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('감사로그에 생성 이력을 남긴다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await service.create(
        {
          code: 'welcome10',
          discountType: CouponDiscountType.PERCENTAGE,
          discountValue: 10,
        },
        'admin@example.com',
      );

      expect(auditLogService.record).toHaveBeenCalledWith(
        'coupon.create',
        'admin@example.com',
        'coupon-1',
        expect.objectContaining({ code: 'welcome10' }),
      );
    });
  });

  describe('update', () => {
    it('존재하지 않는 쿠폰이면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('missing', { isActive: false }, 'admin@example.com'),
      ).rejects.toThrow(NotFoundException);
    });

    it('감사로그에 수정 이력을 남긴다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon());

      await service.update('coupon-1', { isActive: false }, 'admin@example.com');

      expect(auditLogService.record).toHaveBeenCalledWith(
        'coupon.update',
        'admin@example.com',
        'coupon-1',
        expect.objectContaining({ isActive: false }),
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
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      } as unknown as EntityManager;

      const result = await service.applyCoupon('welcome10', 10000, managerMock, '010-1234-5678');

      expect(queryBuilderMock.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(result.discountAmount).toBe(1000);
      expect(coupon.usedCount).toBe(3);
      expect(managerMock.save).toHaveBeenCalledWith(Coupon, coupon);
      expect(managerMock.save).toHaveBeenCalledWith(
        CouponUsage,
        expect.objectContaining({ coupon, identifier: '010-1234-5678' }),
      );
    });

    it('사용 기록을 주문 연결 전 상태(order: null)로 저장해 돌려준다', async () => {
      const coupon = buildCoupon({
        discountType: CouponDiscountType.FIXED_AMOUNT,
        discountValue: 1000,
      });
      const managerMock = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(coupon),
        }),
        count: jest.fn().mockResolvedValue(0),
        save: jest
          .fn()
          .mockImplementation((_entity, value) => Promise.resolve({ id: 'usage-1', ...value })),
        create: jest.fn().mockImplementation((_entity, value) => value),
      } as unknown as EntityManager;

      const result = await service.applyCoupon('welcome10', 10000, managerMock, '010-1234-5678');

      expect(result.usage).toEqual(expect.objectContaining({ id: 'usage-1', order: null }));
    });

    it('1인당 사용 한도를 채운 연락처는 거부한다', async () => {
      const coupon = buildCoupon({ perUserLimit: 1 });
      const queryBuilderMock = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(coupon),
      };
      const managerMock = {
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
        count: jest.fn().mockResolvedValue(1),
        save: jest.fn(),
        create: jest.fn(),
      } as unknown as EntityManager;

      await expect(
        service.applyCoupon('welcome10', 10000, managerMock, '010-1234-5678'),
      ).rejects.toThrow(BadRequestException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it('1인당 한도가 남아있으면(사용 이력 < perUserLimit) 통과한다', async () => {
      const coupon = buildCoupon({ perUserLimit: 2 });
      const queryBuilderMock = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(coupon),
      };
      const managerMock = {
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
        count: jest.fn().mockResolvedValue(1),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      } as unknown as EntityManager;

      await expect(
        service.applyCoupon('welcome10', 10000, managerMock, '010-1234-5678'),
      ).resolves.toBeDefined();
    });
  });

  describe('previewDiscount - 1인당 사용 한도', () => {
    it('연락처를 함께 전달하고 한도를 채웠으면 거부한다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon({ perUserLimit: 1 }));
      couponUsageRepository.count.mockResolvedValue(1);

      await expect(service.previewDiscount('WELCOME10', 10000, '010-1234-5678')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('연락처를 전달하지 않으면 1인당 한도 체크를 건너뛴다', async () => {
      couponRepository.findOne.mockResolvedValue(buildCoupon({ perUserLimit: 1 }));

      await expect(service.previewDiscount('WELCOME10', 10000)).resolves.toBeDefined();
      expect(couponUsageRepository.count).not.toHaveBeenCalled();
    });
  });

  describe('findAllPubliclyAvailable', () => {
    it('활성화 + 기간 내 + 한도 미소진 조건으로 필터링해서 조회한다', async () => {
      const coupons = [buildCoupon()];
      const queryBuilderMock = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(coupons),
      };
      couponRepository.createQueryBuilder.mockReturnValue(
        queryBuilderMock as unknown as ReturnType<Repository<Coupon>['createQueryBuilder']>,
      );

      const result = await service.findAllPubliclyAvailable();

      expect(queryBuilderMock.where).toHaveBeenCalledWith('coupon.isActive = :isActive', {
        isActive: true,
      });
      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        '(coupon.validFrom IS NULL OR coupon.validFrom <= :now)',
        expect.objectContaining({ now: expect.any(Date) }),
      );
      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        '(coupon.validUntil IS NULL OR coupon.validUntil >= :now)',
        expect.objectContaining({ now: expect.any(Date) }),
      );
      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        '(coupon.usageLimit IS NULL OR coupon.usedCount < coupon.usageLimit)',
      );
      expect(result).toBe(coupons);
    });
  });

  describe('releaseUsageForOrder (주문 취소 시 쿠폰 사용 되돌리기)', () => {
    const buildManager = (usage: unknown, coupon: Coupon | null) =>
      ({
        findOne: jest.fn().mockResolvedValue(usage),
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(coupon),
        }),
        delete: jest.fn().mockResolvedValue(undefined),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      }) as unknown as EntityManager & { delete: jest.Mock; save: jest.Mock };

    it('주문에 연결된 사용 기록을 지우고 사용 횟수를 1 줄인다(쿠폰 행 잠금)', async () => {
      const coupon = buildCoupon({ usedCount: 3 });
      const manager = buildManager({ id: 'usage-1', coupon }, coupon);

      await service.releaseUsageForOrder('order-1', manager);

      expect(manager.delete).toHaveBeenCalledWith(CouponUsage, { id: 'usage-1' });
      expect(coupon.usedCount).toBe(2);
      expect(manager.save).toHaveBeenCalledWith(Coupon, coupon);
    });

    it('연결된 사용 기록이 없으면(쿠폰 미사용 주문) 아무것도 하지 않는다', async () => {
      const manager = buildManager(null, null);

      await service.releaseUsageForOrder('order-1', manager);

      expect(manager.delete).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('사용 횟수가 이미 0이면 음수로 내리지 않는다', async () => {
      const coupon = buildCoupon({ usedCount: 0 });
      const manager = buildManager({ id: 'usage-1', coupon }, coupon);

      await service.releaseUsageForOrder('order-1', manager);

      expect(coupon.usedCount).toBe(0);
      expect(manager.save).not.toHaveBeenCalled();
    });
  });
});
