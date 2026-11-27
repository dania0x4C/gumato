import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { OrderService } from './order.service';
import { Order } from './domain/order.entity';
import { OrderItem } from './domain/order-item.entity';
import { OrderStatus } from './domain/order-status.enum';
import { OrderStatusHistory } from './domain/order-status-history.entity';
import { AdminOrderQueryDto } from './dto/admin-order-query.dto';
import { AdminOrderSortBy } from './dto/admin-order-sort-by.enum';
import { ProductOption } from '../product/domain/product-option.entity';
import { StockMovementService } from '../product/stock-movement.service';
import { StockMovementReason } from '../product/domain/stock-movement.entity';
import { RestockSubscriptionService } from '../product/restock-subscription.service';
import { NotificationService } from '../../core/notification/notification.interface';
import { EmailService } from '../../core/email/email.interface';
import { CouponService } from '../coupon/coupon.service';
import { CancellationReasonCategory } from '../../core/enums/cancellation-reason-category.enum';
import { AppSettingsService } from '../settings/app-settings.service';
import { AppSettings } from '../settings/domain/app-settings.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('OrderService', () => {
  const buildOrder = (status: OrderStatus, overrides: Partial<Order> = {}): Order =>
    ({
      id: 'order-1',
      status,
      user: { email: 'customer@example.com' },
      items: [],
      courier: null,
      trackingNumber: null,
      paymentDueAt: null,
      ...overrides,
    }) as unknown as Order;

  let orderRepository: jest.Mocked<
    Pick<Repository<Order>, 'findOne' | 'find' | 'update' | 'createQueryBuilder' | 'save'>
  >;
  let dataSource: { transaction: jest.Mock };
  let managerMock: jest.Mocked<
    Pick<EntityManager, 'save' | 'create' | 'find' | 'createQueryBuilder'>
  >;
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let notificationService: jest.Mocked<NotificationService>;
  let emailService: jest.Mocked<EmailService>;
  let stockMovementService: jest.Mocked<Pick<StockMovementService, 'record'>>;
  let restockSubscriptionService: jest.Mocked<
    Pick<RestockSubscriptionService, 'autoSubscribeWishlistedUsers' | 'notifySubscribers'>
  >;
  let couponService: jest.Mocked<
    Pick<CouponService, 'applyCoupon' | 'linkUsageToOrder' | 'releaseUsageForOrder'>
  >;
  let appSettingsService: jest.Mocked<Pick<AppSettingsService, 'get'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: OrderService;
  // transitionStatus()가 트랜잭션 안에서 행 잠금을 걸고 다시 조회하는 "현재 주문" 값을
  // 테스트별로 지정합니다. 대부분 orderRepository.findOne에 넘긴 것과 같은 객체를 씁니다.
  let currentLockedOrder: Order | null;

  beforeEach(() => {
    currentLockedOrder = null;
    managerMock = {
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockImplementation((entity: unknown) => {
        if (entity === Order) {
          return {
            setLock: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getRawMany: jest.fn().mockResolvedValue([]),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockImplementation(() => Promise.resolve(currentLockedOrder)),
          };
        }
        return {
          setLock: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawMany: jest.fn().mockResolvedValue([]),
          where: jest.fn().mockReturnThis(),
          getMany: jest.fn().mockResolvedValue([]),
        };
      }),
    } as unknown as jest.Mocked<
      Pick<EntityManager, 'save' | 'create' | 'find' | 'createQueryBuilder'>
    >;
    dataSource = {
      transaction: jest
        .fn()
        .mockImplementation((cb) => cb(managerMock as unknown as EntityManager)),
    };
    orderRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({ affected: 0 }),
      createQueryBuilder: jest.fn(),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    // admin.adminEmails는 재고부족 알림 발송 시 순회(for...of)되므로, 이 키를
    // 구체적으로 다루지 않는 테스트에서도 배열이어야 합니다(그 외 키는 대부분
    // paymentDueHours류 숫자만 신경 쓰므로 24를 기본값으로 유지합니다).
    configService = {
      get: jest.fn().mockImplementation((key: unknown) => (key === 'admin.adminEmails' ? [] : 24)),
    };
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };
    emailService = { send: jest.fn().mockResolvedValue(undefined) };
    stockMovementService = { record: jest.fn().mockResolvedValue(undefined) };
    restockSubscriptionService = {
      autoSubscribeWishlistedUsers: jest.fn().mockResolvedValue(undefined),
      notifySubscribers: jest.fn().mockResolvedValue(undefined),
    };
    couponService = {
      applyCoupon: jest.fn(),
      linkUsageToOrder: jest.fn().mockResolvedValue(undefined),
      releaseUsageForOrder: jest.fn().mockResolvedValue(undefined),
    };
    appSettingsService = {
      get: jest.fn().mockResolvedValue({
        id: 'settings-1',
        shippingFee: 3000,
        freeShippingThreshold: 30000,
        lowStockThreshold: 5,
        updatedAt: new Date(),
      } as AppSettings),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new OrderService(
      orderRepository as unknown as Repository<Order>,
      {} as unknown as Repository<OrderStatusHistory>,
      dataSource as unknown as DataSource,
      configService as unknown as ConfigService,
      stockMovementService as unknown as StockMovementService,
      restockSubscriptionService as unknown as RestockSubscriptionService,
      notificationService,
      emailService,
      couponService as unknown as CouponService,
      appSettingsService as unknown as AppSettingsService,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('registerShipment', () => {
    it('PREPARING 상태 주문에 송장을 등록하면 SHIPPED로 전이하고 배송 정보를 저장한다', async () => {
      const order = buildOrder(OrderStatus.PREPARING);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      const result = await service.registerShipment(
        'order-1',
        'CJ대한통운',
        '123456789',
        'admin@example.com',
      );

      expect(result.status).toBe(OrderStatus.SHIPPED);
      expect(result.courier).toBe('CJ대한통운');
      expect(result.trackingNumber).toBe('123456789');
      // 주문 저장 1회 + 상태 이력 저장 1회
      expect(managerMock.save).toHaveBeenCalledTimes(2);
    });

    it('배송 시작 시에는 문자를 보내지 않는다(SMS는 주문접수 확인에만 사용)', async () => {
      const order = buildOrder(OrderStatus.PREPARING, { recipientPhone: '010-9999-8888' });
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await service.registerShipment('order-1', 'CJ대한통운', '123456789', 'admin@example.com');

      expect(notificationService.send).not.toHaveBeenCalled();
    });

    it('배송 준비 전 상태(PENDING_PAYMENT)에서는 송장 등록을 거부한다', async () => {
      const order = buildOrder(OrderStatus.PENDING_PAYMENT);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await expect(
        service.registerShipment('order-1', 'CJ대한통운', '123456789', 'admin@example.com'),
      ).rejects.toThrow(BadRequestException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it('이미 배송완료(DELIVERED)된 주문에는 송장을 다시 등록할 수 없다', async () => {
      const order = buildOrder(OrderStatus.DELIVERED);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await expect(
        service.registerShipment('order-1', 'CJ대한통운', '123456789', 'admin@example.com'),
      ).rejects.toThrow(BadRequestException);
    });

    it('이미 발송(SHIPPED)된 주문에 다시 등록을 요청하면 상태 전이 없이 송장 정보만 정정하고 감사로그를 남긴다', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, {
        courier: 'CJ대한통운',
        trackingNumber: '000000000',
      });
      orderRepository.findOne.mockResolvedValue(order);

      const result = await service.registerShipment(
        'order-1',
        '한진택배',
        '123456789',
        'admin@example.com',
      );

      expect(result.status).toBe(OrderStatus.SHIPPED);
      expect(result.courier).toBe('한진택배');
      expect(result.trackingNumber).toBe('123456789');
      // 상태 전이가 아니므로 트랜잭션(managerMock.save)이 아니라 리포지토리로 직접 저장합니다.
      expect(orderRepository.save).toHaveBeenCalled();
      expect(managerMock.save).not.toHaveBeenCalled();
      expect(auditLogService.record).toHaveBeenCalledWith(
        'order.shipment_update',
        'admin@example.com',
        'order-1',
        expect.objectContaining({
          previousCourier: 'CJ대한통운',
          previousTrackingNumber: '000000000',
          courier: '한진택배',
          trackingNumber: '123456789',
        }),
      );
    });

    it('트랜잭션 안에서 다시 조회했을 때 이미 다른 상태로 바뀌어 있으면(경쟁 상태) 전이를 거부한다', async () => {
      // orderRepository.findOne(호출부의 최초 조회)은 PREPARING을 보여주지만, 그 사이
      // 다른 요청이 먼저 처리되어 실제 잠금 조회 시점엔 이미 CANCELED로 바뀐 상황을 가정합니다.
      orderRepository.findOne.mockResolvedValue(buildOrder(OrderStatus.PREPARING));
      currentLockedOrder = buildOrder(OrderStatus.CANCELED);

      await expect(
        service.registerShipment('order-1', 'CJ대한통운', '123456789', 'admin@example.com'),
      ).rejects.toThrow(BadRequestException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it('반환된 주문에 items를 채운다 (QueryBuilder로 잠금 조회한 엔티티는 eager 관계가 비어있어, 채우지 않으면 컨트롤러의 응답 변환에서 죽음)', async () => {
      const order = buildOrder(OrderStatus.PREPARING);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;
      const items = [{ id: 'item-1' }] as unknown as OrderItem[];
      managerMock.find.mockResolvedValue(items);

      const result = await service.registerShipment(
        'order-1',
        'CJ대한통운',
        '123456789',
        'admin@example.com',
      );

      expect(managerMock.find).toHaveBeenCalledWith(
        OrderItem,
        expect.objectContaining({ where: { order: { id: 'order-1' } } }),
      );
      expect(result.items).toBe(items);
    });
  });

  describe('updateStatus - 배송완료 알림', () => {
    it('DELIVERED로 전이해도 문자를 보내지 않는다(SMS는 주문접수 확인에만 사용)', async () => {
      const order = buildOrder(OrderStatus.SHIPPED, { recipientPhone: '010-9999-8888' });
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await service.updateStatus('order-1', OrderStatus.DELIVERED, 'admin@example.com');

      expect(notificationService.send).not.toHaveBeenCalled();
    });

    it('DELIVERED가 아닌 전이(예: PAID -> PREPARING)에서는 배송 알림을 보내지 않는다', async () => {
      const order = buildOrder(OrderStatus.PAID);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await service.updateStatus('order-1', OrderStatus.PREPARING, 'admin@example.com');

      expect(notificationService.send).not.toHaveBeenCalled();
    });
  });

  describe('createOrder - 결제 기한 설정', () => {
    it('결제를 시작하기 전까지 재고를 붙잡아둘 시간(분, checkoutHoldMinutes) 뒤를 기한으로 저장한다', async () => {
      const productRepoManager = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawMany: jest.fn().mockResolvedValue([]),
          where: jest.fn().mockReturnThis(),
          getMany: jest
            .fn()
            .mockResolvedValue([
              { id: 'product-1', isActive: true, stock: 10, name: '사과', price: 10000 },
            ]),
        }),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      };
      dataSource.transaction.mockImplementation((cb) =>
        cb(productRepoManager as unknown as EntityManager),
      );

      const before = Date.now();
      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });
      const after = Date.now();

      const dueAt = (order.paymentDueAt as Date).getTime();
      // configService mock은 숫자 설정에 모두 24를 돌려주므로 24분입니다.
      expect(dueAt).toBeGreaterThanOrEqual(before + 24 * 60 * 1000 - 1000);
      expect(dueAt).toBeLessThanOrEqual(after + 24 * 60 * 1000 + 1000);
    });

    it('배송 메시지를 저장하고, 비어 있으면 null로 저장한다', async () => {
      const productRepoManager = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawMany: jest.fn().mockResolvedValue([]),
          where: jest.fn().mockReturnThis(),
          getMany: jest
            .fn()
            .mockResolvedValue([
              { id: 'product-1', isActive: true, stock: 10, name: '사과', price: 10000 },
            ]),
        }),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      };
      dataSource.transaction.mockImplementation((cb) =>
        cb(productRepoManager as unknown as EntityManager),
      );
      const baseDto = {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true as const,
      };

      const withMessage = await service.createOrder('user-1', {
        ...baseDto,
        deliveryMessage: '문 앞에 놓아주세요',
      });
      const withEmpty = await service.createOrder('user-1', { ...baseDto, deliveryMessage: '' });

      expect(withMessage.deliveryMessage).toBe('문 앞에 놓아주세요');
      expect(withEmpty.deliveryMessage).toBeNull();
    });

    it('userId가 null이면(비회원 주문) user 없이 주문번호를 발급해 생성한다', async () => {
      const productRepoManager = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawMany: jest.fn().mockResolvedValue([]),
          where: jest.fn().mockReturnThis(),
          getMany: jest
            .fn()
            .mockResolvedValue([
              { id: 'product-1', isActive: true, stock: 10, name: '사과', price: 10000 },
            ]),
        }),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      };
      dataSource.transaction.mockImplementation((cb) =>
        cb(productRepoManager as unknown as EntityManager),
      );

      const order = await service.createOrder(null, {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(order.user).toBeNull();
      expect(order.orderNumber).toMatch(/^G\d{8}-[A-Z0-9]+$/);
    });
  });

  describe('createOrder - 상품 옵션', () => {
    // Product와 ProductOption 각각의 잠금 조회에 서로 다른 결과를 반환하도록,
    // 엔티티 클래스별로 분기하는 createQueryBuilder mock을 구성합니다.
    const buildOptionAwareManager = (
      productResult: unknown[],
      optionResult: unknown[],
    ): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockImplementation((entity: unknown) => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest
          .fn()
          .mockResolvedValue(entity === ProductOption ? optionResult : productResult),
      })),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    it('옵션을 선택하면 상품이 아닌 옵션의 재고를 차감하고 옵션 가격을 사용한다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 5000 };
      const option = {
        id: 'option-1',
        isActive: true,
        stock: 5,
        name: '3kg',
        price: 12000,
        product: { id: 'product-1' },
      };
      const manager = buildOptionAwareManager([product], [option]);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', productOptionId: 'option-1', quantity: 2 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(option.stock).toBe(3);
      expect(product.stock).toBe(10);
      // 이 테스트는 옵션 가격 반영을 검증하는 것이 목적이라, 배송비 기본값에 따라
      // 흔들리는 totalAmount 대신 옵션 가격만 반영하는 itemsAmount로 확인합니다.
      expect(Number(order.itemsAmount)).toBe(24000);
      expect(order.items[0].optionName).toBe('3kg');
      expect(stockMovementService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'product-1',
          productOptionId: 'option-1',
          reason: StockMovementReason.ORDER_SALE,
          quantityChange: -2,
          stockAfter: 3,
          orderId: order.id,
        }),
        expect.anything(),
      );
    });

    it('옵션 재고가 부족하면 상품 재고와 무관하게 주문을 거부한다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 100, name: '당근', price: 5000 };
      const option = {
        id: 'option-1',
        isActive: true,
        stock: 1,
        name: '3kg',
        price: 12000,
        product: { id: 'product-1' },
      };
      const manager = buildOptionAwareManager([product], [option]);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await expect(
        service.createOrder('user-1', {
          items: [{ productId: 'product-1', productOptionId: 'option-1', quantity: 2 }],
          recipientName: '홍길동',
          recipientPhone: '010-1234-5678',
          shippingAddress: '서울',
          agreedToRefundPolicy: true,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('다른 상품에 속한 옵션 id를 지정하면 거부한다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 5000 };
      const option = {
        id: 'option-1',
        isActive: true,
        stock: 5,
        name: '3kg',
        price: 12000,
        product: { id: 'other-product' },
      };
      const manager = buildOptionAwareManager([product], [option]);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await expect(
        service.createOrder('user-1', {
          items: [{ productId: 'product-1', productOptionId: 'option-1', quantity: 1 }],
          recipientName: '홍길동',
          recipientPhone: '010-1234-5678',
          shippingAddress: '서울',
          agreedToRefundPolicy: true,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createOrder - 재고 부족 알림', () => {
    const buildManagerForStock = (product: {
      id: string;
      isActive: boolean;
      stock: number;
      name: string;
      price: number;
    }): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([product]),
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    beforeEach(() => {
      configService.get.mockImplementation((key: unknown) => {
        if (key === 'order.paymentDueHours') return 24;
        if (key === 'admin.adminEmails') return ['admin@example.com'];
        return undefined;
      });
    });

    it('재고가 임계치 아래로 처음 떨어지면 관리자에게 알림을 보낸다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 6, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 2 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(emailService.send).toHaveBeenCalledWith(
        'admin@example.com',
        expect.any(String),
        expect.stringContaining('당근'),
      );
    });

    it('이미 임계치 아래였던 상품은 추가로 판매되어도 다시 알리지 않는다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 3, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      // 회원 주문은 SMS를 보내지 않으므로(마이페이지에서 바로 확인 가능), 여기서는
      // 비회원 주문으로 호출해 SMS 발송 여부까지 함께 검증합니다.
      await service.createOrder(null, {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      // 주문 접수 알림(고객, SMS)만 발송되고, 재고부족 알림(관리자, 이메일)은 발송되지 않아야 합니다.
      expect(notificationService.send).toHaveBeenCalledTimes(1);
      expect(emailService.send).not.toHaveBeenCalled();
    });

    it('임계치 이상으로 재고가 충분하면 알림을 보내지 않는다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 20, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder(null, {
        items: [{ productId: 'product-1', quantity: 2 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(notificationService.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('createOrder - 비회원 주문확인 이메일', () => {
    const buildManagerForStock = (product: {
      id: string;
      isActive: boolean;
      stock: number;
      name: string;
      price: number;
    }): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([product]),
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    beforeEach(() => {
      configService.get.mockImplementation((key: unknown) => {
        if (key === 'order.paymentDueHours') return 24;
        if (key === 'admin.adminEmails') return [];
        return undefined;
      });
    });

    it('이메일을 남기면 주문확인 메일을 보낸다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder(null, {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        recipientEmail: 'guest@example.com',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(emailService.send).toHaveBeenCalledWith(
        'guest@example.com',
        expect.any(String),
        expect.any(String),
      );
    });

    it('이메일을 남기지 않으면 이메일을 보내지 않는다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder(null, {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(emailService.send).not.toHaveBeenCalled();
    });
  });

  describe('createOrder - 찜한 상품 품절 시 재입고 알림 자동 등록', () => {
    const buildManagerForStock = (product: {
      id: string;
      isActive: boolean;
      stock: number;
      name: string;
      price: number;
    }): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([product]),
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    beforeEach(() => {
      configService.get.mockImplementation((key: unknown) => {
        if (key === 'order.paymentDueHours') return 24;
        if (key === 'admin.adminEmails') return [];
        return undefined;
      });
    });

    it('재고가 0으로 막 떨어지면 자동 재입고 등록을 호출한다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 1, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(restockSubscriptionService.autoSubscribeWishlistedUsers).toHaveBeenCalledWith(
        'product-1',
      );
    });

    it('재고가 아직 남아있으면 호출하지 않는다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 5000 };
      const manager = buildManagerForStock(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(restockSubscriptionService.autoSubscribeWishlistedUsers).not.toHaveBeenCalled();
    });
  });

  describe('cancelOrder - 옵션 상품 재고 복구', () => {
    it('옵션이 선택된 주문 항목을 취소하면 상품이 아닌 옵션의 재고를 복구한다', async () => {
      const option = { id: 'option-1', stock: 3 };
      const order = buildOrder(OrderStatus.PENDING_PAYMENT);
      const items = [
        {
          product: { id: 'product-1' },
          productOption: { id: 'option-1' },
          quantity: 2,
        },
      ] as unknown as OrderItem[];
      const productOptionManager = {
        createQueryBuilder: jest.fn().mockImplementation((entity: unknown) => {
          if (entity === Order) {
            return {
              setLock: jest.fn().mockReturnThis(),
              select: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              getRawMany: jest.fn().mockResolvedValue([]),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue(order),
            };
          }
          return {
            setLock: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getRawMany: jest.fn().mockResolvedValue([]),
            where: jest.fn().mockReturnThis(),
            getMany: jest.fn().mockResolvedValue(entity === ProductOption ? [option] : []),
          };
        }),
        find: jest.fn().mockResolvedValue(items),
        save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
        create: jest.fn().mockImplementation((_entity, value) => value),
      };
      dataSource.transaction.mockImplementation((cb) =>
        cb(productOptionManager as unknown as EntityManager),
      );
      orderRepository.findOne.mockResolvedValue(order);

      await service.cancelOrder('order-1', {
        reason: '재고 복구 테스트',
        reasonCategory: CancellationReasonCategory.OTHER,
        changedByEmail: 'admin@example.com',
      });

      expect(option.stock).toBe(5);
      // 취소된 주문에서 쓴 쿠폰 사용도 같은 트랜잭션에서 되돌린다
      expect(couponService.releaseUsageForOrder).toHaveBeenCalledWith(
        'order-1',
        productOptionManager,
      );
      expect(stockMovementService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'product-1',
          productOptionId: 'option-1',
          reason: StockMovementReason.ORDER_CANCELED_RESTORE,
          quantityChange: 2,
          stockAfter: 5,
          orderId: 'order-1',
          actorEmail: 'admin@example.com',
        }),
        expect.anything(),
      );
    });
  });

  describe('createOrder - 배송비', () => {
    const buildManagerForProduct = (product: {
      id: string;
      isActive: boolean;
      stock: number;
      name: string;
      price: number;
    }): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([product]),
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    beforeEach(() => {
      configService.get.mockImplementation((key: unknown) => {
        if (key === 'order.paymentDueHours') return 24;
        return undefined;
      });
    });

    it('상품 금액이 무료배송 기준보다 낮으면 배송비가 부과된다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 10000 };
      const manager = buildManagerForProduct(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(Number(order.itemsAmount)).toBe(10000);
      expect(Number(order.shippingFee)).toBe(3000);
      expect(Number(order.totalAmount)).toBe(13000);
    });

    it('상품 금액이 무료배송 기준 이상이면 배송비가 0원이다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 10000 };
      const manager = buildManagerForProduct(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 3 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(Number(order.itemsAmount)).toBe(30000);
      expect(Number(order.shippingFee)).toBe(0);
      expect(Number(order.totalAmount)).toBe(30000);
    });
  });

  describe('createOrder - 쿠폰 할인', () => {
    const buildManagerForProduct = (product: {
      id: string;
      isActive: boolean;
      stock: number;
      name: string;
      price: number;
    }): { createQueryBuilder: jest.Mock; save: jest.Mock; create: jest.Mock } => ({
      createQueryBuilder: jest.fn().mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([product]),
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
      create: jest.fn().mockImplementation((_entity, value) => value),
    });

    beforeEach(() => {
      configService.get.mockImplementation((key: unknown) => {
        if (key === 'order.paymentDueHours') return 24;
        return undefined;
      });
    });

    it('쿠폰 코드가 있으면 CouponService에 할인 전 상품 금액으로 적용을 위임하고, 할인만큼 총액에서 뺀다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 10000 };
      const manager = buildManagerForProduct(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));
      couponService.applyCoupon.mockResolvedValue({
        coupon: { code: 'WELCOME3000' } as never,
        discountAmount: 3000,
        usage: { id: 'usage-1' } as never,
      });

      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
        couponCode: 'welcome3000',
      });

      expect(couponService.applyCoupon).toHaveBeenCalledWith(
        'welcome3000',
        10000,
        manager,
        '010-1234-5678',
      );
      expect(order.couponCode).toBe('WELCOME3000');
      // 취소 시 되돌릴 수 있도록, 저장된 주문과 쿠폰 사용 기록을 같은 트랜잭션에서 연결한다
      expect(couponService.linkUsageToOrder).toHaveBeenCalledWith(
        { id: 'usage-1' },
        order.id,
        manager,
      );
      expect(Number(order.discountAmount)).toBe(3000);
      // 상품금액 10000 + 배송비 3000(무료배송 기준 미달) - 할인 3000
      expect(Number(order.totalAmount)).toBe(10000);
    });

    it('쿠폰 코드가 없으면 CouponService를 호출하지 않는다', async () => {
      const product = { id: 'product-1', isActive: true, stock: 10, name: '당근', price: 10000 };
      const manager = buildManagerForProduct(product);
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      const order = await service.createOrder('user-1', {
        items: [{ productId: 'product-1', quantity: 1 }],
        recipientName: '홍길동',
        recipientPhone: '010-1234-5678',
        shippingAddress: '서울',
        agreedToRefundPolicy: true,
      });

      expect(couponService.applyCoupon).not.toHaveBeenCalled();
      expect(order.couponCode).toBeNull();
      expect(Number(order.discountAmount)).toBe(0);
    });
  });

  describe('findByOrderNumberForGuest', () => {
    it('주문번호+연락처가 일치하는 비회원 주문을 찾아 반환한다', async () => {
      const guestOrder = buildOrder(OrderStatus.PENDING_PAYMENT, { user: null });
      orderRepository.findOne.mockResolvedValue(guestOrder);

      const result = await service.findByOrderNumberForGuest({
        orderNumber: 'G20260716-ABC123',
        recipientPhone: '010-1234-5678',
      });

      expect(result).toBe(guestOrder);
    });

    it('일치하는 주문이 없으면 어느 쪽이 틀렸는지 구분 없이 동일한 오류를 던진다', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findByOrderNumberForGuest({
          orderNumber: 'G20260716-ABC123',
          recipientPhone: '010-9999-9999',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('claimGuestOrder', () => {
    it('주문번호+연락처가 일치하면 비회원 주문을 해당 회원 계정으로 연결한다', async () => {
      const guestOrder = buildOrder(OrderStatus.PENDING_PAYMENT, { user: null });
      orderRepository.findOne.mockResolvedValue(guestOrder);

      const result = await service.claimGuestOrder('user-1', {
        orderNumber: 'G20260716-ABC123',
        recipientPhone: '010-1234-5678',
      });

      expect(orderRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ user: { id: 'user-1' } }),
      );
      expect(result.user).toEqual({ id: 'user-1' });
    });

    it('이미 다른 회원에게 연결됐거나 존재하지 않는 주문번호+연락처면 연결을 거부한다', async () => {
      // findByOrderNumberForGuest가 user: IsNull() 조건으로 조회하므로, 이미 누군가에게
      // 연결된 주문은 애초에 조회되지 않아 여기서도 동일한 오류로 막힙니다.
      orderRepository.findOne.mockResolvedValue(null);

      await expect(
        service.claimGuestOrder('user-1', {
          orderNumber: 'G20260716-ABC123',
          recipientPhone: '010-9999-9999',
        }),
      ).rejects.toThrow(NotFoundException);
      expect(orderRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('cancelOrder - 결제 흐름과의 연동', () => {
    it('잠금 조회한 최신 상태가 allowedFrom에 없으면 취소하지 않는다(검사-취소 사이 경쟁 상태)', async () => {
      const order = buildOrder(OrderStatus.PREPARING);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;

      await expect(
        service.cancelOrder('order-1', {
          reason: '단순 변심',
          reasonCategory: CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
          changedByEmail: 'customer@example.com',
          allowedFrom: [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it('withinTransaction 콜백을 주문 취소와 같은 트랜잭션(manager)에서 실행한다', async () => {
      const order = buildOrder(OrderStatus.PENDING_PAYMENT);
      orderRepository.findOne.mockResolvedValue(order);
      currentLockedOrder = order;
      const withinTransaction = jest.fn().mockResolvedValue(undefined);

      await service.cancelOrder('order-1', {
        reason: '결제 기한 초과',
        reasonCategory: CancellationReasonCategory.PAYMENT_TIMEOUT,
        changedByEmail: 'system',
        withinTransaction,
      });

      expect(withinTransaction).toHaveBeenCalledWith(
        managerMock,
        expect.objectContaining({ id: 'order-1' }),
      );
      expect(order.status).toBe(OrderStatus.CANCELED);
    });

    it('취소로 재고가 0에서 다시 생기면 재입고 알림을 보낸다', async () => {
      const product = { id: 'product-1', stock: 0 };
      const order = buildOrder(OrderStatus.PAID);
      currentLockedOrder = order;
      orderRepository.findOne.mockResolvedValue(order);
      managerMock.find.mockResolvedValue([
        { product: { id: 'product-1' }, productOption: null, quantity: 3 },
      ] as never);
      managerMock.createQueryBuilder.mockImplementation((entity: unknown) => {
        if (entity === Order) {
          return {
            setLock: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(order),
          } as never;
        }
        return {
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getMany: jest.fn().mockResolvedValue([product]),
        } as never;
      });

      await service.cancelOrder('order-1', {
        reason: '취소',
        reasonCategory: CancellationReasonCategory.OTHER,
        changedByEmail: 'admin@example.com',
      });

      expect(product.stock).toBe(3);
      expect(restockSubscriptionService.notifySubscribers).toHaveBeenCalledWith('product-1', null);
    });
  });

  describe('updateStatus - 취소/환불은 전용 흐름으로만', () => {
    it.each([OrderStatus.PAID, OrderStatus.CANCELED, OrderStatus.REFUNDED])(
      '%s로의 단순 상태 변경은 거부한다(결제 확인/취소 없이 주문만 바뀌는 것을 방지)',
      async (status) => {
        await expect(service.updateStatus('order-1', status, 'admin@example.com')).rejects.toThrow(
          BadRequestException,
        );
        expect(orderRepository.findOne).not.toHaveBeenCalled();
      },
    );
  });

  describe('createOrder - 옵션 필수', () => {
    it('활성 옵션이 있는 상품을 옵션 없이 주문하면 거부한다(쓰지 않는 상품 기본 재고에서 빠지는 것을 방지)', async () => {
      const manager = {
        createQueryBuilder: jest.fn().mockImplementation(() => ({
          setLock: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getMany: jest
            .fn()
            .mockResolvedValue([
              { id: 'product-1', isActive: true, stock: 10, name: '사과', price: 10000 },
            ]),
          getRawMany: jest.fn().mockResolvedValue([{ productId: 'product-1' }]),
        })),
        save: jest.fn(),
        create: jest.fn().mockImplementation((_entity, value) => value),
      };
      dataSource.transaction.mockImplementation((cb) => cb(manager as unknown as EntityManager));

      await expect(
        service.createOrder('user-1', {
          items: [{ productId: 'product-1', quantity: 1 }],
          recipientName: '홍길동',
          recipientPhone: '010-1234-5678',
          shippingAddress: '서울',
          agreedToRefundPolicy: true,
        }),
      ).rejects.toThrow('옵션을 선택해주세요');
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  describe('findAllForAdmin', () => {
    type AdminOrderQueryBuilderMock = {
      leftJoin: jest.Mock;
      andWhere: jest.Mock;
      orderBy: jest.Mock;
      addOrderBy: jest.Mock;
      select: jest.Mock;
      addSelect: jest.Mock;
      offset: jest.Mock;
      limit: jest.Mock;
      getCount: jest.Mock;
      getRawMany: jest.Mock;
    };

    const buildQueryBuilderMock = (
      count = 0,
      rawRows: Array<Record<string, unknown>> = [],
    ): AdminOrderQueryBuilderMock => {
      const qb = {} as AdminOrderQueryBuilderMock;
      qb.leftJoin = jest.fn().mockReturnValue(qb);
      qb.andWhere = jest.fn().mockReturnValue(qb);
      qb.orderBy = jest.fn().mockReturnValue(qb);
      qb.addOrderBy = jest.fn().mockReturnValue(qb);
      qb.select = jest.fn().mockReturnValue(qb);
      qb.addSelect = jest.fn().mockReturnValue(qb);
      qb.offset = jest.fn().mockReturnValue(qb);
      qb.limit = jest.fn().mockReturnValue(qb);
      qb.getCount = jest.fn().mockResolvedValue(count);
      qb.getRawMany = jest.fn().mockResolvedValue(rawRows);
      return qb;
    };

    const buildQuery = (overrides: Partial<AdminOrderQueryDto> = {}): AdminOrderQueryDto =>
      Object.assign(new AdminOrderQueryDto(), { page: 1, limit: 20, ...overrides });

    it('조건에 맞는 주문이 없으면 목록 조회 없이 빈 배열을 반환한다', async () => {
      const qb = buildQueryBuilderMock(0);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );

      const result = await service.findAllForAdmin(buildQuery());

      expect(result).toEqual({ items: [], total: 0 });
      expect(qb.getRawMany).not.toHaveBeenCalled();
    });

    it('id를 먼저 페이지네이션 조회한 뒤 find()로 eager 관계를 채우고 정렬 순서대로 재배열한다', async () => {
      const qb = buildQueryBuilderMock(2, [{ id: 'order-2' }, { id: 'order-1' }]);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );
      orderRepository.find.mockResolvedValue([
        { id: 'order-1' } as Order,
        { id: 'order-2' } as Order,
      ]);

      const result = await service.findAllForAdmin(buildQuery({ page: 2, limit: 10 }));

      // skip()/take()는 join이 있으면 조용히 무시되고 LIMIT/OFFSET 자체가 생략되므로,
      // offset()/limit()으로 명시적인 LIMIT/OFFSET을 강제해야 합니다.
      expect(qb.offset).toHaveBeenCalledWith(10);
      expect(qb.limit).toHaveBeenCalledWith(10);
      expect(result.total).toBe(2);
      expect(result.items.map((order) => order.id)).toEqual(['order-2', 'order-1']);
    });

    it('상태 필터를 지정하면 andWhere로 걸린다', async () => {
      const qb = buildQueryBuilderMock(0);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );

      await service.findAllForAdmin(buildQuery({ status: OrderStatus.PAID }));

      expect(qb.andWhere).toHaveBeenCalledWith('order.status = :status', {
        status: OrderStatus.PAID,
      });
    });

    it('검색어를 지정하면 연락처는 하이픈을 제거하고 비교한다', async () => {
      const qb = buildQueryBuilderMock(0);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );

      await service.findAllForAdmin(buildQuery({ search: '010-1234-5678' }));

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining("REPLACE(order.recipientPhone, '-', '')"),
        {
          keyword: '%010-1234-5678%',
          phoneKeyword: '%01012345678%',
        },
      );
    });

    it('정렬을 지정하지 않으면 결제확인순(미확인 건은 맨 뒤)으로 정렬한다', async () => {
      const qb = buildQueryBuilderMock(0);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );

      await service.findAllForAdmin(buildQuery());

      expect(qb.orderBy).toHaveBeenCalledWith('payment.confirmedAt IS NULL', 'ASC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('payment.confirmedAt', 'ASC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('order.createdAt', 'ASC');
    });

    it('금액 높은순을 지정하면 totalAmount DESC로 정렬한다', async () => {
      const qb = buildQueryBuilderMock(0);
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );

      await service.findAllForAdmin(buildQuery({ sortBy: AdminOrderSortBy.AMOUNT_DESC }));

      expect(qb.orderBy).toHaveBeenCalledWith('order.totalAmount', 'DESC');
    });
  });

  describe('findAllForAdminExport', () => {
    it('주문에 결제 정보(입금자명/결제확인일시)를 함께 묶어서 반환한다', async () => {
      const confirmedAt = new Date('2026-01-01T00:00:00.000Z');
      const qb = {
        leftJoin: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        getRawMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'order-1', depositorName: '홍길동', paymentConfirmedAt: confirmedAt },
          ]),
      };
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );
      orderRepository.find.mockResolvedValue([{ id: 'order-1' } as Order]);

      const result = await service.findAllForAdminExport(undefined, undefined, undefined);

      expect(result).toEqual([
        {
          order: { id: 'order-1' },
          depositorName: '홍길동',
          paymentConfirmedAt: confirmedAt,
        },
      ]);
    });

    it('id에 대응하는 주문을 찾지 못하면(경합 등으로 그 사이 삭제) 결과에서 제외한다', async () => {
      const qb = {
        leftJoin: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        getRawMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'missing-order', depositorName: null, paymentConfirmedAt: null },
          ]),
      };
      orderRepository.createQueryBuilder.mockReturnValue(
        qb as unknown as ReturnType<Repository<Order>['createQueryBuilder']>,
      );
      orderRepository.find.mockResolvedValue([]);

      const result = await service.findAllForAdminExport(undefined, undefined, undefined);

      expect(result).toEqual([]);
    });
  });
});
