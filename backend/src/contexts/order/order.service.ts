import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import {
  Between,
  DataSource,
  EntityManager,
  In,
  IsNull,
  LessThan,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { Order } from './domain/order.entity';
import { OrderItem } from './domain/order-item.entity';
import { OrderStatus } from './domain/order-status.enum';
import { OrderStatusHistory } from './domain/order-status-history.entity';
import { isValidOrderStatusTransition } from './domain/order-status-transitions';
import { generateOrderNumber } from './domain/order-number.util';
import { Product } from '../product/domain/product.entity';
import { ProductOption } from '../product/domain/product-option.entity';
import { RecordStockMovementInput, StockMovementService } from '../product/stock-movement.service';
import { StockMovementReason } from '../product/domain/stock-movement.entity';
import { RestockSubscriptionService } from '../product/restock-subscription.service';
import { Payment } from '../payment/domain/payment.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { GuestOrderLookupDto } from './dto/guest-order-lookup.dto';
import { AdminOrderQueryDto } from './dto/admin-order-query.dto';
import { AdminOrderSortBy } from './dto/admin-order-sort-by.enum';
import { OrderStatsResponseDto } from './dto/order-stats-response.dto';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../core/notification/notification.interface';
import { EMAIL_SERVICE, EmailService } from '../../core/email/email.interface';
import { CouponService } from '../coupon/coupon.service';
import { AppSettingsService } from '../settings/app-settings.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CancellationReasonCategory } from '../../core/enums/cancellation-reason-category.enum';
import * as Sentry from '@sentry/nestjs';

const CANCELABLE_BY_CUSTOMER: OrderStatus[] = [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID];

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderStatusHistory)
    private readonly orderStatusHistoryRepository: Repository<OrderStatusHistory>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly stockMovementService: StockMovementService,
    private readonly restockSubscriptionService: RestockSubscriptionService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
    private readonly couponService: CouponService,
    private readonly appSettingsService: AppSettingsService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async createOrder(userId: string | null, dto: CreateOrderDto): Promise<Order> {
    const lowStockAlerts: string[] = [];
    const appSettings = await this.appSettingsService.get();
    const lowStockThreshold = appSettings.lowStockThreshold;
    // 위시리스트는 옵션이 아니라 상품 단위라, 옵션 재고가 아닌 "상품 자체" 재고가 0이
    // 되는 경우만 모아둡니다.
    const outOfStockProductIds: string[] = [];

    const order = await this.dataSource.transaction(async (manager) => {
      const productIds = dto.items.map((item) => item.productId);
      // 동시 주문으로 인한 재고 초과 판매를 막기 위해 행 잠금을 걸고 조회합니다.
      const products = await manager
        .createQueryBuilder(Product, 'product')
        .setLock('pessimistic_write')
        .where('product.id IN (:...productIds)', { productIds })
        .getMany();

      const optionIds = dto.items
        .map((item) => item.productOptionId)
        .filter((id): id is string => Boolean(id));
      // eager:true는 QueryBuilder에는 적용되지 않으므로 product 관계를 명시적으로 조인합니다.
      const options = optionIds.length
        ? await manager
            .createQueryBuilder(ProductOption, 'option')
            .leftJoinAndSelect('option.product', 'product')
            .setLock('pessimistic_write')
            .where('option.id IN (:...optionIds)', { optionIds })
            .getMany()
        : [];

      const items: OrderItem[] = [];
      // orderId는 주문이 저장된 뒤에야 확정되므로, 재고 이력은 일단 모아뒀다가
      // 주문 저장 직후 한 트랜잭션 안에서 함께 기록합니다.
      const pendingStockMovements: Omit<RecordStockMovementInput, 'orderId'>[] = [];
      let itemsAmount = 0;

      for (const requested of dto.items) {
        const product = products.find((candidate) => candidate.id === requested.productId);
        if (!product || !product.isActive) {
          throw new NotFoundException(`상품을 찾을 수 없습니다: ${requested.productId}`);
        }

        let option: ProductOption | null = null;
        if (requested.productOptionId) {
          option = options.find((candidate) => candidate.id === requested.productOptionId) ?? null;
          if (!option || !option.isActive || option.product.id !== product.id) {
            throw new NotFoundException(
              `상품 옵션을 찾을 수 없습니다: ${requested.productOptionId}`,
            );
          }
        }

        const stockHolder = option ?? product;
        if (stockHolder.stock < requested.quantity) {
          throw new BadRequestException(
            `재고가 부족합니다: ${product.name}${option ? ` (${option.name})` : ''}`,
          );
        }

        const stockBefore = stockHolder.stock;
        stockHolder.stock -= requested.quantity;
        if (option) {
          await manager.save(ProductOption, option);
        } else {
          await manager.save(Product, product);
        }

        // 재고가 임계치 아래로 "떨어지는 순간"에만 알리도록, 이전 재고가 임계치 이상이었을 때만 기록합니다.
        // 그렇지 않으면 이미 부족한 상품이 팔릴 때마다 매번 알림이 발송됩니다.
        if (stockBefore >= lowStockThreshold && stockHolder.stock < lowStockThreshold) {
          const label = option ? `${product.name} (${option.name})` : product.name;
          lowStockAlerts.push(`- ${label}: 남은 재고 ${stockHolder.stock}개`);
        }
        // 마찬가지로 0에 "막 도달하는 순간"에만 자동 등록하면 되므로, 이전 재고가
        // 있었을 때만 기록합니다.
        if (!option && stockBefore > 0 && stockHolder.stock === 0) {
          outOfStockProductIds.push(product.id);
        }

        pendingStockMovements.push({
          productId: product.id,
          productOptionId: option?.id ?? null,
          reason: StockMovementReason.ORDER_SALE,
          quantityChange: -requested.quantity,
          stockAfter: stockHolder.stock,
          actorEmail: null,
        });

        const unitPrice = option ? option.price : product.price;
        // 옵션에 원가가 따로 설정되어 있지 않으면 상품 기본 원가를 씁니다. 나중에 원가가
        // 바뀌어도 이 주문 시점의 마진을 정확히 계산할 수 있도록 스냅샷해둡니다.
        const unitCostPrice = option?.costPrice ?? product.costPrice;
        const item = manager.create(OrderItem, {
          product,
          productOption: option,
          productName: product.name,
          optionName: option ? option.name : null,
          unitPrice,
          unitCostPrice,
          quantity: requested.quantity,
        });
        items.push(item);
        itemsAmount += Number(unitPrice) * requested.quantity;
      }

      // 무료배송 기준은 쿠폰 할인 전 상품 금액으로 판단합니다. 할인 때문에 오히려
      // 무료배송 혜택을 잃는 상황을 막기 위해서입니다.
      const shippingFee =
        itemsAmount >= appSettings.freeShippingThreshold ? 0 : appSettings.shippingFee;

      let discountAmount = 0;
      let appliedCouponCode: string | null = null;
      if (dto.couponCode) {
        const applied = await this.couponService.applyCoupon(
          dto.couponCode,
          itemsAmount,
          manager,
          dto.recipientPhone,
        );
        discountAmount = applied.discountAmount;
        appliedCouponCode = applied.coupon.code;
      }

      const totalAmount = itemsAmount + shippingFee - discountAmount;

      const paymentDueHours = this.configService.get<number>('order.paymentDueHours') ?? 24;
      const paymentDueAt = new Date(Date.now() + paymentDueHours * 60 * 60 * 1000);

      const order = manager.create(Order, {
        user: userId ? { id: userId } : null,
        orderNumber: generateOrderNumber(),
        status: OrderStatus.PENDING_PAYMENT,
        itemsAmount,
        shippingFee,
        couponCode: appliedCouponCode,
        discountAmount,
        totalAmount,
        recipientName: dto.recipientName,
        recipientPhone: dto.recipientPhone,
        recipientEmail: dto.recipientEmail ?? null,
        shippingAddress: dto.shippingAddress,
        paymentDueAt,
        items,
      });
      const savedOrder = await manager.save(Order, order);

      await manager.save(
        OrderStatusHistory,
        manager.create(OrderStatusHistory, {
          order: savedOrder,
          fromStatus: null,
          toStatus: OrderStatus.PENDING_PAYMENT,
          reason: null,
          changedByEmail: null,
        }),
      );

      for (const movement of pendingStockMovements) {
        await this.stockMovementService.record({ ...movement, orderId: savedOrder.id }, manager);
      }

      return savedOrder;
    });

    // 주문 생성 자체는 이미 완료됐으므로, 알림 발송 실패가 주문을 실패시키지 않도록 별도로 처리합니다.
    // 다만 실패가 완전히 조용히 사라지지 않도록 Sentry에는 남깁니다(예: 알림 채널 설정이
    // 잘못돼 모든 발송이 실패해도 알아챌 방법이 없었던 문제).
    void this.notificationService
      .send(order.recipientPhone, `[Gumato] 주문이 접수되었습니다. 주문번호: ${order.orderNumber}`)
      .catch((error) => Sentry.captureException(error));

    // 특히 비회원 주문은 문자를 놓치거나 실패하면 스스로 주문을 다시 찾을 방법이
    // 없었습니다(주문번호를 받을 다른 통로가 없었음). 이메일을 남긴 경우에만 발송합니다.
    if (order.recipientEmail) {
      void this.emailService
        .send(
          order.recipientEmail,
          '[Gumato] 주문이 접수되었습니다',
          `주문번호: ${order.orderNumber}\n결제 금액: ${order.totalAmount.toLocaleString()}원\n\n이 이메일로 주문 내역을 다시 확인하실 수 있습니다.`,
        )
        .catch((error) => Sentry.captureException(error));
    }

    if (lowStockAlerts.length > 0) {
      const adminEmails = this.configService.get<string[]>('admin.adminEmails') ?? [];
      const message = lowStockAlerts.join('\n');
      for (const adminEmail of adminEmails) {
        void this.emailService
          .send(adminEmail, '[Gumato] 재고 부족 알림', message)
          .catch((error) => Sentry.captureException(error));
      }
    }

    // 방금 품절된 상품을 찜해둔 회원이 있다면, 재입고 알림을 또 신청하지 않아도 되도록
    // 자동으로 등록합니다.
    for (const productId of outOfStockProductIds) {
      void this.restockSubscriptionService
        .autoSubscribeWishlistedUsers(productId)
        .catch((error) => Sentry.captureException(error));
    }

    return order;
  }

  async findAllForUser(userId: string): Promise<Order[]> {
    return this.orderRepository.find({
      where: { user: { id: userId } },
      order: { createdAt: 'DESC' },
    });
  }

  async findByIdForUser(userId: string, orderId: string): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { id: orderId, user: { id: userId } },
    });
    if (!order) {
      throw new NotFoundException('주문을 찾을 수 없습니다.');
    }
    return order;
  }

  // 비회원 주문조회: user가 없는(비회원) 주문 중 주문번호+연락처가 모두 일치해야 조회됩니다.
  // 존재 여부를 추측할 수 없도록, 어느 쪽이 틀렸는지는 구분하지 않고 동일한 오류로 응답합니다.
  async findByOrderNumberForGuest(dto: GuestOrderLookupDto): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: {
        orderNumber: dto.orderNumber,
        recipientPhone: dto.recipientPhone,
        user: IsNull(),
      },
    });
    if (!order) {
      throw new NotFoundException(
        '주문 정보를 찾을 수 없습니다. 주문번호와 연락처를 확인해주세요.',
      );
    }
    return order;
  }

  // 비회원으로 주문한 뒤 나중에 회원가입/로그인한 고객이, 그 주문을 본인 계정의
  // 주문내역으로 가져올 수 있게 합니다. 전화번호가 같다고 자동으로 연결하지는
  // 않습니다(번호가 재사용/오기입될 수 있어 남의 주문이 잘못 연결될 위험이 있음).
  // 대신 비회원 주문조회와 동일한 본인 확인(주문번호+연락처)을 거친 뒤에만 연결합니다.
  async claimGuestOrder(userId: string, dto: GuestOrderLookupDto): Promise<Order> {
    const order = await this.findByOrderNumberForGuest(dto);
    order.user = { id: userId } as never;
    return this.orderRepository.save(order);
  }

  // 대시보드의 "전체 주문"/"주문 상태별 건수" 카드용입니다. 페이지네이션 도입 이후
  // 관리자 주문 목록 API가 최대 limit개만 내려주게 되어, 이 통계는 전체 건수가
  // 필요한 이 용도로는 더 이상 쓸 수 없습니다 — DB에서 직접 집계합니다.
  async getOrderStatsForAdmin(): Promise<OrderStatsResponseDto> {
    const rows = await this.orderRepository
      .createQueryBuilder('order')
      .select('order.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('order.status')
      .getRawMany<{ status: OrderStatus; count: string }>();

    const counts = rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = Number(row.count);
      return acc;
    }, {});
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);

    return { total, counts };
  }

  async findAllForAdmin(query: AdminOrderQueryDto): Promise<{ items: Order[]; total: number }> {
    const qb = this.buildAdminOrderFilterQuery(query.search, query.status, query.sortBy);
    const total = await qb.getCount();
    if (total === 0) {
      return { items: [], total: 0 };
    }

    // skip()/take()는 join이 있으면(joinAttributes.length > 0) 조용히 무시되고 LIMIT/OFFSET
    // 자체가 생략됩니다(TypeORM이 join 시 fan-out을 감안한 특수 처리를 getMany()에서만
    // 적용하기 때문). getRawMany()로 id만 뽑아내는 여기서는 fan-out 문제가 없으므로
    // offset()/limit()으로 평범한 LIMIT/OFFSET을 직접 강제합니다.
    const idRows = await qb
      .select('order.id', 'id')
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getRawMany<{ id: string }>();

    const items = await this.hydrateOrdersInOrder(idRows.map((row) => row.id));
    return { items, total };
  }

  // 엑셀 내보내기는 화면 페이지네이션과 무관하게 현재 조건에 맞는 주문 전체가 필요하고,
  // 한 줄에 입금자명/결제확인일시도 함께 표시하므로 결제 정보를 같이 묶어 반환합니다.
  async findAllForAdminExport(
    search: string | undefined,
    status: OrderStatus | undefined,
    sortBy: AdminOrderSortBy | undefined,
  ): Promise<
    Array<{ order: Order; depositorName: string | null; paymentConfirmedAt: Date | null }>
  > {
    const qb = this.buildAdminOrderFilterQuery(search, status, sortBy);
    const rows = await qb
      .select('order.id', 'id')
      .addSelect('payment.depositorName', 'depositorName')
      .addSelect('payment.confirmedAt', 'paymentConfirmedAt')
      .getRawMany<{ id: string; depositorName: string | null; paymentConfirmedAt: Date | null }>();

    const orders = await this.hydrateOrdersInOrder(rows.map((row) => row.id));
    const ordersById = new Map(orders.map((order) => [order.id, order]));

    return rows
      .filter((row) => ordersById.has(row.id))
      .map((row) => ({
        order: ordersById.get(row.id) as Order,
        depositorName: row.depositorName,
        paymentConfirmedAt: row.paymentConfirmedAt,
      }));
  }

  // 검색/상태 필터/정렬을 목록 조회와 엑셀 내보내기가 동일하게 적용해야 화면에 보이는
  // 것과 내보낸 파일의 내용이 어긋나지 않습니다. 입금자명 검색·결제확인순 정렬 모두
  // payments 테이블 값이 필요해 LEFT JOIN합니다(결제 전 주문도 걸러지면 안 되므로 INNER 아님).
  private buildAdminOrderFilterQuery(
    search: string | undefined,
    status: OrderStatus | undefined,
    sortBy: AdminOrderSortBy | undefined,
  ): SelectQueryBuilder<Order> {
    const qb = this.orderRepository
      .createQueryBuilder('order')
      .leftJoin(Payment, 'payment', 'payment.order_id = order.id');

    if (status) {
      qb.andWhere('order.status = :status', { status });
    }

    if (search) {
      // 연락처는 하이픈 유무를 섞어 저장/검색할 수 있어 양쪽 다 하이픈을 제거하고 비교합니다.
      qb.andWhere(
        `(order.orderNumber LIKE :keyword
          OR order.recipientName LIKE :keyword
          OR REPLACE(order.recipientPhone, '-', '') LIKE :phoneKeyword
          OR payment.depositorName LIKE :keyword)`,
        { keyword: `%${search}%`, phoneKeyword: `%${search.replace(/-/g, '')}%` },
      );
    }

    switch (sortBy) {
      case AdminOrderSortBy.NEWEST:
        qb.orderBy('order.createdAt', 'DESC');
        break;
      case AdminOrderSortBy.OLDEST:
        qb.orderBy('order.createdAt', 'ASC');
        break;
      case AdminOrderSortBy.AMOUNT_DESC:
        qb.orderBy('order.totalAmount', 'DESC');
        break;
      case AdminOrderSortBy.AMOUNT_ASC:
        qb.orderBy('order.totalAmount', 'ASC');
        break;
      case AdminOrderSortBy.PAYMENT_CONFIRMED:
      default:
        // 입금 확인된 순서대로 처리하는 게 실제 발송 흐름과 맞아서 기본 정렬로 씁니다.
        // 아직 미확인(NULL)인 주문은 맨 뒤로 보냅니다.
        qb.orderBy('payment.confirmedAt IS NULL', 'ASC')
          .addOrderBy('payment.confirmedAt', 'ASC')
          .addOrderBy('order.createdAt', 'ASC');
        break;
    }

    return qb;
  }

  // 필터/정렬은 payments와 조인한 쿼리빌더로 계산하지만, 응답에는 items/user 같은 eager
  // 관계가 채워진 완전한 Order 엔티티가 필요합니다. QueryBuilder는 eager 관계를 자동으로
  // 로드하지 않고, 1:N인 items를 조인해서 페이지네이션하면 개수가 뒤틀리므로, id만 먼저
  // 골라낸 뒤 find()로 다시 조회합니다. find()의 In() 조회는 순서를 보장하지 않으므로
  // 앞서 정렬해둔 id 순서로 재배열합니다.
  private async hydrateOrdersInOrder(ids: string[]): Promise<Order[]> {
    if (ids.length === 0) {
      return [];
    }
    const orders = await this.orderRepository.find({ where: { id: In(ids) } });
    const byId = new Map(orders.map((order) => [order.id, order]));
    return ids.map((id) => byId.get(id)).filter((order): order is Order => order !== undefined);
  }

  async findByIdOrFail(orderId: string): Promise<Order> {
    const order = await this.orderRepository.findOne({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('주문을 찾을 수 없습니다.');
    }
    return order;
  }

  async findHistory(orderId: string): Promise<OrderStatusHistory[]> {
    await this.findByIdOrFail(orderId);
    return this.orderStatusHistoryRepository.find({
      where: { order: { id: orderId } },
      order: { createdAt: 'ASC' },
    });
  }

  async updateStatus(orderId: string, status: OrderStatus, changedByEmail: string): Promise<Order> {
    const order = await this.findByIdOrFail(orderId);
    return this.transitionStatus(order, status, changedByEmail, null);
  }

  // 결제 확인처럼 다른 트랜잭션에 함께 묶여야 하는 호출을 위한 진입점입니다.
  // 결제 상태 변경과 주문 상태 변경이 하나의 트랜잭션으로 묶이지 않으면,
  // 주문 전이가 실패했는데 결제만 CONFIRMED로 남는 데이터 불일치가 발생할 수 있습니다.
  async markPaidWithinTransaction(
    manager: EntityManager,
    orderId: string,
    changedByEmail: string,
  ): Promise<Order> {
    const order = await manager.findOne(Order, { where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('주문을 찾을 수 없습니다.');
    }
    return this.transitionStatus(order, OrderStatus.PAID, changedByEmail, null, manager);
  }

  async cancelOrder(
    userId: string,
    orderId: string,
    reason: string,
    reasonCategory?: CancellationReasonCategory,
  ): Promise<Order> {
    const order = await this.findByIdForUser(userId, orderId);
    if (!CANCELABLE_BY_CUSTOMER.includes(order.status)) {
      throw new BadRequestException('배송 준비가 시작된 주문은 직접 취소할 수 없습니다.');
    }
    // findByIdForUser가 user.id === userId 조건으로 조회했으므로 user는 항상 존재합니다.
    // 고객 본인이 취소하는 것 자체가 "고객 변심"의 의미이므로, 분류를 따로 안 골라도 기본값을 채웁니다.
    return this.transitionStatus(
      order,
      OrderStatus.CANCELED,
      order.user!.email,
      reason,
      undefined,
      reasonCategory ?? CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
    );
  }

  async cancelOrderAsAdmin(
    orderId: string,
    reason: string,
    adminEmail: string,
    reasonCategory: CancellationReasonCategory,
  ): Promise<Order> {
    const order = await this.findByIdOrFail(orderId);
    return this.transitionStatus(
      order,
      OrderStatus.CANCELED,
      adminEmail,
      reason,
      undefined,
      reasonCategory,
    );
  }

  // 입금 기한을 넘긴 결제대기 주문을 자동으로 취소하고 재고를 복구합니다. 스케줄러가 주기적으로 호출합니다.
  async expireOverdueOrders(): Promise<number> {
    const overdueOrders = await this.orderRepository.find({
      where: { status: OrderStatus.PENDING_PAYMENT, paymentDueAt: LessThan(new Date()) },
    });

    for (const order of overdueOrders) {
      await this.transitionStatus(
        order,
        OrderStatus.CANCELED,
        'system',
        '입금 기한 초과로 자동 취소',
        undefined,
        CancellationReasonCategory.PAYMENT_TIMEOUT,
      );
      // 리마인드도 없이 조용히 취소되면, 고객은 사이트에 다시 들어와보고서야 주문이
      // 사라진 걸 알게 됩니다. 취소 자체는 이미 끝났으므로 알림 실패가 취소를
      // 되돌리지는 않습니다.
      void this.notificationService
        .send(
          order.recipientPhone,
          `[Gumato] 입금 기한이 지나 주문(${order.orderNumber})이 취소되었습니다.`,
        )
        .catch((error) => Sentry.captureException(error));
    }

    return overdueOrders.length;
  }

  // 입금 기한이 얼마 남지 않은 주문에 리마인드 문자를 보냅니다. 마감 임박을 몰라
  // 깜빡하고 놓치는 경우를 줄이기 위함이며, 스케줄러가 주기적으로 호출합니다.
  // 5분마다 도는 크론이 매번 다시 훑어도 같은 주문에 중복 발송되지 않도록
  // paymentReminderSentAt으로 이미 보낸 건은 걸러냅니다.
  async sendPaymentReminders(): Promise<number> {
    const leadHours = this.configService.get<number>('order.paymentReminderLeadHours') ?? 3;
    const reminderThreshold = new Date(Date.now() + leadHours * 60 * 60 * 1000);

    const dueSoonOrders = await this.orderRepository.find({
      where: {
        status: OrderStatus.PENDING_PAYMENT,
        paymentReminderSentAt: IsNull(),
        paymentDueAt: Between(new Date(), reminderThreshold),
      },
    });
    if (dueSoonOrders.length === 0) {
      return 0;
    }

    for (const order of dueSoonOrders) {
      void this.notificationService
        .send(
          order.recipientPhone,
          `[Gumato] 주문(${order.orderNumber}) 입금 기한이 얼마 남지 않았습니다. 빠른 입금 부탁드립니다.`,
        )
        .catch((error) => Sentry.captureException(error));
    }

    await this.orderRepository.update(
      { id: In(dueSoonOrders.map((order) => order.id)) },
      { paymentReminderSentAt: new Date() },
    );

    return dueSoonOrders.length;
  }

  // 송장 등록은 배송 시작(PREPARING -> SHIPPED) 전이와 함께 이뤄집니다.
  async registerShipment(
    orderId: string,
    courier: string,
    trackingNumber: string,
    changedByEmail: string,
  ): Promise<Order> {
    const order = await this.findByIdOrFail(orderId);

    // 이미 발송 처리된 주문이면 오타 등을 정정하는 경우입니다. 상태는 이미 SHIPPED라
    // 다시 전이할 필요가 없고(SHIPPED->SHIPPED는 유효한 전이가 아님), 값만 갱신합니다.
    // 실제 택배사 조회 없이는 "진짜 송장번호인지"까지 검증할 수 없어(관리자가 직접
    // 입력 → 조회 링크만 생성하는 소형 쇼핑몰 방식이라 대부분의 쇼핑몰 솔루션도
    // 마찬가지) 잘못 입력됐을 때 고치는 경로를 열어둡니다.
    if (order.status === OrderStatus.SHIPPED) {
      const previousCourier = order.courier;
      const previousTrackingNumber = order.trackingNumber;
      order.courier = courier;
      order.trackingNumber = trackingNumber;
      const saved = await this.orderRepository.save(order);
      await this.auditLogService.record('order.shipment_update', changedByEmail, orderId, {
        previousCourier,
        previousTrackingNumber,
        courier,
        trackingNumber,
      });
      return saved;
    }

    order.courier = courier;
    order.trackingNumber = trackingNumber;
    return this.transitionStatus(order, OrderStatus.SHIPPED, changedByEmail, null);
  }

  private async transitionStatus(
    order: Order,
    toStatus: OrderStatus,
    changedByEmail: string,
    reason: string | null,
    externalManager?: EntityManager,
    reasonCategory: CancellationReasonCategory | null = null,
  ): Promise<Order> {
    const run = async (manager: EntityManager): Promise<Order> => {
      // 관리자의 입금확인/취소와 입금기한 초과 자동취소 크론처럼, 서로 다른 경로가
      // 거의 동시에 같은 주문을 전이하려는 경쟁 상태를 막기 위해 트랜잭션 안에서
      // 행 잠금을 걸고 최신 상태를 다시 읽은 뒤 검증합니다. 트랜잭션 밖에서 읽은
      // order 객체의 상태는 그 사이 이미 바뀌어있을 수 있어 신뢰하지 않습니다.
      const lockedOrder = await manager
        .createQueryBuilder(Order, 'order')
        .setLock('pessimistic_write')
        .where('order.id = :id', { id: order.id })
        .getOne();
      if (!lockedOrder) {
        throw new NotFoundException('주문을 찾을 수 없습니다.');
      }
      if (!isValidOrderStatusTransition(lockedOrder.status, toStatus)) {
        throw new BadRequestException(
          `'${lockedOrder.status}' 상태에서 '${toStatus}'로 변경할 수 없습니다.`,
        );
      }
      const fromStatus = lockedOrder.status;
      // registerShipment()가 호출부에서 미리 세팅해둔 courier/trackingNumber는
      // 새로 잠금 조회한 엔티티에는 없으므로 그대로 옮겨줍니다.
      lockedOrder.courier = order.courier;
      lockedOrder.trackingNumber = order.trackingNumber;
      // eager:true는 QueryBuilder에는 적용되지 않아 items가 채워지지 않습니다. 취소 시
      // 재고 복구뿐 아니라, 이 메서드가 반환하는 주문을 그대로 API 응답으로 내려줄 때도
      // (toOrderResponseDto가 order.items를 항상 참조함) 필요해 모든 전이에서 채웁니다.
      lockedOrder.items = await manager.find(OrderItem, {
        where: { order: { id: lockedOrder.id } },
      });

      if (toStatus === OrderStatus.CANCELED) {
        await this.restoreStock(manager, lockedOrder, changedByEmail);
        lockedOrder.canceledAt = new Date();
        lockedOrder.cancelReason = reason;
        lockedOrder.cancelReasonCategory = reasonCategory;
      }
      if (toStatus === OrderStatus.SHIPPED) {
        lockedOrder.shippedAt = new Date();
      }
      if (toStatus === OrderStatus.DELIVERED) {
        lockedOrder.deliveredAt = new Date();
      }

      lockedOrder.status = toStatus;
      const savedOrder = await manager.save(Order, lockedOrder);

      await manager.save(
        OrderStatusHistory,
        manager.create(OrderStatusHistory, {
          order: savedOrder,
          fromStatus,
          toStatus,
          reason,
          changedByEmail,
        }),
      );

      return savedOrder;
    };

    // 결제 확인처럼 이미 트랜잭션 안에서 호출되는 경우, 새 트랜잭션을 열지 않고
    // 전달받은 manager를 그대로 사용해 하나의 원자적 작업으로 묶습니다.
    const savedOrder = externalManager
      ? await run(externalManager)
      : await this.dataSource.transaction(run);

    // 배송 시작/완료는 고객이 가장 궁금해하는 순간인데도 지금까지 아무 알림이 가지
    // 않았습니다(주문접수/입금확인 알림만 있었음). 상태 전이 자체는 이미 끝났으므로
    // 알림 실패가 전이를 되돌리지 않도록 트랜잭션 밖에서 별도로 처리합니다.
    if (toStatus === OrderStatus.SHIPPED) {
      void this.notificationService
        .send(
          savedOrder.recipientPhone,
          `[Gumato] 상품이 발송되었습니다. (${savedOrder.courier} ${savedOrder.trackingNumber})`,
        )
        .catch((error) => Sentry.captureException(error));
    }
    if (toStatus === OrderStatus.DELIVERED) {
      void this.notificationService
        .send(savedOrder.recipientPhone, '[Gumato] 배송이 완료되었습니다. 이용해주셔서 감사합니다.')
        .catch((error) => Sentry.captureException(error));
    }

    return savedOrder;
  }

  private async restoreStock(
    manager: EntityManager,
    order: Order,
    changedByEmail: string,
  ): Promise<void> {
    const productOnlyItems = order.items.filter((item) => !item.productOption);
    const optionItems = order.items.filter((item) => item.productOption);

    if (productOnlyItems.length > 0) {
      const productIds = productOnlyItems.map((item) => item.product.id);
      const products = await manager
        .createQueryBuilder(Product, 'product')
        .setLock('pessimistic_write')
        .where('product.id IN (:...productIds)', { productIds })
        .getMany();

      for (const item of productOnlyItems) {
        const product = products.find((candidate) => candidate.id === item.product.id);
        if (!product) {
          continue;
        }
        product.stock += item.quantity;
        await manager.save(Product, product);
        await this.stockMovementService.record(
          {
            productId: product.id,
            reason: StockMovementReason.ORDER_CANCELED_RESTORE,
            quantityChange: item.quantity,
            stockAfter: product.stock,
            orderId: order.id,
            actorEmail: changedByEmail,
          },
          manager,
        );
      }
    }

    if (optionItems.length > 0) {
      const optionIds = optionItems.map((item) => item.productOption!.id);
      const options = await manager
        .createQueryBuilder(ProductOption, 'option')
        .setLock('pessimistic_write')
        .where('option.id IN (:...optionIds)', { optionIds })
        .getMany();

      for (const item of optionItems) {
        const option = options.find((candidate) => candidate.id === item.productOption!.id);
        if (!option) {
          continue;
        }
        option.stock += item.quantity;
        await manager.save(ProductOption, option);
        await this.stockMovementService.record(
          {
            productId: item.product.id,
            productOptionId: option.id,
            reason: StockMovementReason.ORDER_CANCELED_RESTORE,
            quantityChange: item.quantity,
            stockAfter: option.stock,
            orderId: order.id,
            actorEmail: changedByEmail,
          },
          manager,
        );
      }
    }
  }
}
