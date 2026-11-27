import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { Payment } from '../payment/domain/payment.entity';
import { CAPTURED_PAYMENT_STATUSES, PaymentStatus } from '../payment/domain/payment-status.enum';
import { OrderItem } from '../order/domain/order-item.entity';
import { Product } from '../product/domain/product.entity';
import { AnalyticsGranularity, RevenueQueryDto } from './dto/revenue-query.dto';
import {
  CategoryRevenueDto,
  ProductGroupDetailDto,
  ProductGroupRevenueDto,
  ProductGroupSummaryDto,
  RevenuePeriodDto,
} from './dto/revenue-response.dto';

interface RevenueRawRow {
  period: string;
  itemsRevenue: string | null;
  shippingRevenue: string | null;
  totalRevenue: string | null;
  orderCount: string;
}

interface CostRawRow {
  period: string;
  cost: string | null;
}

interface RefundRawRow {
  period: string;
  refundCount: string;
  refundAmount: string | null;
}

interface ProductGroupRawRow {
  groupKey: string;
  revenue: string | null;
  cost: string | null;
  quantitySold: string | null;
  orderCount: string;
}

interface CategoryRawRow {
  category: string;
  revenue: string | null;
  cost: string | null;
  quantitySold: string | null;
  orderCount: string;
}

// "매출"은 실제로 입금이 확인된(CONFIRMED, 일부만 환불된 PARTIALLY_REFUNDED 포함) 결제
// 기준으로 집계합니다. 전액 환불(REFUNDED)되면 이 조건에서 빠지고, 부분 환불 금액은 매출과
// 상계하지 않고 환불 지표(refundAmount)로 따로 보여줍니다.
@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  private dateFormat(granularity: AnalyticsGranularity): string {
    switch (granularity) {
      case AnalyticsGranularity.YEAR:
        return '%Y';
      case AnalyticsGranularity.MONTH:
        return '%Y-%m';
      default:
        return '%Y-%m-%d';
    }
  }

  // 매출/원가/그룹 상세 쿼리 모두 결제확인 시각(payment.confirmedAt) 기준으로 기간을
  // 좁히므로, 이 필터링 로직을 한 곳에 모아둡니다. 쿼리마다 payment 조인의 별칭을
  // 'payment'로 통일해뒀기 때문에 별도 alias 파라미터 없이 재사용할 수 있습니다.
  private applyConfirmedAtRange<T extends object>(
    qb: SelectQueryBuilder<T>,
    query: RevenueQueryDto,
  ): SelectQueryBuilder<T> {
    if (query.from) {
      qb.andWhere('payment.confirmedAt >= :from', { from: query.from });
    }
    if (query.to) {
      qb.andWhere('payment.confirmedAt <= :to', { to: query.to });
    }
    return qb;
  }

  async getRevenueByPeriod(query: RevenueQueryDto): Promise<RevenuePeriodDto[]> {
    const format = this.dateFormat(query.granularity);
    const qb = this.applyConfirmedAtRange(
      this.paymentRepository
        .createQueryBuilder('payment')
        .innerJoin('payment.order', 'order')
        .where('payment.status IN (:...capturedStatuses)', {
          capturedStatuses: CAPTURED_PAYMENT_STATUSES,
        }),
      query,
    );

    const rows = await qb
      .select(`DATE_FORMAT(payment.confirmedAt, '${format}')`, 'period')
      .addSelect('SUM(order.itemsAmount)', 'itemsRevenue')
      .addSelect('SUM(order.shippingFee)', 'shippingRevenue')
      .addSelect('SUM(order.totalAmount)', 'totalRevenue')
      .addSelect('COUNT(DISTINCT order.id)', 'orderCount')
      .groupBy('period')
      .orderBy('period', 'ASC')
      .getRawMany<RevenueRawRow>();

    // order 테이블을 기준으로 집계한 위 쿼리에 order_items까지 조인하면 상품 개수만큼
    // order 합계가 중복 집계되므로, 원가는 완전히 별도 쿼리로 구해서 기간별로 병합합니다.
    const costByPeriod = await this.getCostByPeriod(format, query);
    // 환불은 결제확인(confirmedAt)이 아닌 환불처리(refundedAt) 시점 기준의 별개 지표라
    // 같은 period 키로 병합하되 매출과 직접 상계하지는 않습니다.
    const refundByPeriod = await this.getRefundByPeriod(format, query);

    return rows.map((row) => {
      const itemsRevenue = Number(row.itemsRevenue ?? 0);
      const itemsCost = costByPeriod.get(row.period) ?? 0;
      const refund = refundByPeriod.get(row.period);
      return {
        period: row.period,
        itemsRevenue,
        shippingRevenue: Number(row.shippingRevenue ?? 0),
        totalRevenue: Number(row.totalRevenue ?? 0),
        itemsCost,
        profit: itemsRevenue - itemsCost,
        orderCount: Number(row.orderCount ?? 0),
        refundCount: refund?.count ?? 0,
        refundAmount: refund?.amount ?? 0,
      };
    });
  }

  private async getRefundByPeriod(
    format: string,
    query: RevenueQueryDto,
  ): Promise<Map<string, { count: number; amount: number }>> {
    const qb = this.paymentRepository
      .createQueryBuilder('payment')
      .where('payment.status IN (:...refundStatuses)', {
        refundStatuses: [PaymentStatus.REFUNDED, PaymentStatus.PARTIALLY_REFUNDED],
      });

    if (query.from) {
      qb.andWhere('payment.refundedAt >= :from', { from: query.from });
    }
    if (query.to) {
      qb.andWhere('payment.refundedAt <= :to', { to: query.to });
    }

    const rows = await qb
      .select(`DATE_FORMAT(payment.refundedAt, '${format}')`, 'period')
      .addSelect('COUNT(*)', 'refundCount')
      .addSelect('SUM(payment.refundedAmount)', 'refundAmount')
      .groupBy('period')
      .getRawMany<RefundRawRow>();

    return new Map(
      rows.map((row) => [
        row.period,
        { count: Number(row.refundCount ?? 0), amount: Number(row.refundAmount ?? 0) },
      ]),
    );
  }

  private async getCostByPeriod(
    format: string,
    query: RevenueQueryDto,
  ): Promise<Map<string, number>> {
    const qb = this.applyConfirmedAtRange(
      this.orderItemRepository
        .createQueryBuilder('item')
        .innerJoin('item.order', 'order')
        .innerJoin(Payment, 'payment', 'payment.order_id = order.id')
        .where('payment.status IN (:...capturedStatuses)', {
          capturedStatuses: CAPTURED_PAYMENT_STATUSES,
        }),
      query,
    );

    const rows = await qb
      .select(`DATE_FORMAT(payment.confirmedAt, '${format}')`, 'period')
      .addSelect('SUM(item.unitCostPrice * item.quantity)', 'cost')
      .groupBy('period')
      .getRawMany<CostRawRow>();

    return new Map(rows.map((row) => [row.period, Number(row.cost ?? 0)]));
  }

  async getProductRevenueRanking(): Promise<ProductGroupRevenueDto[]> {
    const rows = await this.orderItemRepository
      .createQueryBuilder('item')
      .innerJoin('item.order', 'order')
      .innerJoin('item.product', 'product')
      .innerJoin(Payment, 'payment', 'payment.order_id = order.id')
      .where('payment.status IN (:...capturedStatuses)', {
        capturedStatuses: CAPTURED_PAYMENT_STATUSES,
      })
      .select('COALESCE(product.groupId, product.id)', 'groupKey')
      .addSelect('SUM(item.unitPrice * item.quantity)', 'revenue')
      .addSelect('SUM(item.unitCostPrice * item.quantity)', 'cost')
      .addSelect('SUM(item.quantity)', 'quantitySold')
      .addSelect('COUNT(DISTINCT order.id)', 'orderCount')
      .groupBy('groupKey')
      .orderBy('revenue', 'DESC')
      .getRawMany<ProductGroupRawRow>();

    if (rows.length === 0) {
      return [];
    }

    const productsByGroup = await this.findProductsByGroupKeys(rows.map((row) => row.groupKey));

    return rows.map((row) => {
      const revenue = Number(row.revenue ?? 0);
      const cost = Number(row.cost ?? 0);
      return {
        groupKey: row.groupKey,
        revenue,
        cost,
        profit: revenue - cost,
        quantitySold: Number(row.quantitySold ?? 0),
        orderCount: Number(row.orderCount ?? 0),
        products: productsByGroup.get(row.groupKey) ?? [],
      };
    });
  }

  // 상품 개별/그룹 단위와 별개로, 관리자가 등록한 카테고리(예: 과일/채소/쌀·잡곡) 기준
  // 매출 순위입니다. 카테고리는 자유 입력 문자열이라 오탈자로 나뉠 수 있는데, 이 랭킹을
  // 보면 그런 분류 오류도 함께 드러납니다.
  async getCategoryRevenueRanking(): Promise<CategoryRevenueDto[]> {
    const rows = await this.orderItemRepository
      .createQueryBuilder('item')
      .innerJoin('item.order', 'order')
      .innerJoin('item.product', 'product')
      .innerJoin(Payment, 'payment', 'payment.order_id = order.id')
      .where('payment.status IN (:...capturedStatuses)', {
        capturedStatuses: CAPTURED_PAYMENT_STATUSES,
      })
      .select('product.category', 'category')
      .addSelect('SUM(item.unitPrice * item.quantity)', 'revenue')
      .addSelect('SUM(item.unitCostPrice * item.quantity)', 'cost')
      .addSelect('SUM(item.quantity)', 'quantitySold')
      .addSelect('COUNT(DISTINCT order.id)', 'orderCount')
      .groupBy('product.category')
      .orderBy('revenue', 'DESC')
      .getRawMany<CategoryRawRow>();

    return rows.map((row) => {
      const revenue = Number(row.revenue ?? 0);
      const cost = Number(row.cost ?? 0);
      return {
        category: row.category,
        revenue,
        cost,
        profit: revenue - cost,
        quantitySold: Number(row.quantitySold ?? 0),
        orderCount: Number(row.orderCount ?? 0),
      };
    });
  }

  async getProductGroupDetail(
    groupKey: string,
    query: RevenueQueryDto,
  ): Promise<ProductGroupDetailDto> {
    const productsByGroup = await this.findProductsByGroupKeys([groupKey]);
    const products = productsByGroup.get(groupKey) ?? [];
    const productIds = products.map((product) => product.id);

    if (productIds.length === 0) {
      return { groupKey, products: [], timeline: [], transactions: [], transactionsHasMore: false };
    }

    const transactionsLimit = query.transactionsLimit ?? 100;

    const format = this.dateFormat(query.granularity);
    const timelineRows = await this.applyConfirmedAtRange(
      this.orderItemRepository
        .createQueryBuilder('item')
        .innerJoin('item.order', 'order')
        .innerJoin(Payment, 'payment', 'payment.order_id = order.id')
        .where('payment.status IN (:...capturedStatuses)', {
          capturedStatuses: CAPTURED_PAYMENT_STATUSES,
        })
        .andWhere('item.product_id IN (:...productIds)', { productIds }),
      query,
    )
      .select(`DATE_FORMAT(payment.confirmedAt, '${format}')`, 'period')
      .addSelect('SUM(item.unitPrice * item.quantity)', 'itemsRevenue')
      .addSelect('0', 'shippingRevenue')
      .addSelect('SUM(item.unitPrice * item.quantity)', 'totalRevenue')
      .addSelect('SUM(item.unitCostPrice * item.quantity)', 'itemsCost')
      .addSelect('COUNT(DISTINCT order.id)', 'orderCount')
      .groupBy('period')
      .orderBy('period', 'ASC')
      .getRawMany<RevenueRawRow & { itemsCost: string | null }>();

    const transactionRows = await this.applyConfirmedAtRange(
      this.orderItemRepository
        .createQueryBuilder('item')
        .innerJoin('item.order', 'order')
        .innerJoin(Payment, 'payment', 'payment.order_id = order.id')
        .where('payment.status IN (:...capturedStatuses)', {
          capturedStatuses: CAPTURED_PAYMENT_STATUSES,
        })
        .andWhere('item.product_id IN (:...productIds)', { productIds }),
      query,
    )
      .select('order.id', 'orderId')
      .addSelect('order.orderNumber', 'orderNumber')
      .addSelect('item.productName', 'productName')
      .addSelect('item.optionName', 'optionName')
      .addSelect('item.unitPrice', 'unitPrice')
      .addSelect('item.quantity', 'quantity')
      .addSelect('payment.confirmedAt', 'confirmedAt')
      .orderBy('payment.confirmedAt', 'DESC')
      // 예전엔 100건으로 고정해서 더 있는지 알 방법이 없었습니다. 1건 더 가져와서
      // "더 보기"가 필요한지 판단합니다.
      .limit(transactionsLimit + 1)
      .getRawMany<{
        orderId: string;
        orderNumber: string;
        productName: string;
        optionName: string | null;
        unitPrice: string;
        quantity: string;
        confirmedAt: Date | null;
      }>();

    return {
      groupKey,
      products,
      timeline: timelineRows.map((row) => {
        const itemsRevenue = Number(row.itemsRevenue ?? 0);
        const itemsCost = Number(row.itemsCost ?? 0);
        return {
          period: row.period,
          itemsRevenue,
          shippingRevenue: 0,
          totalRevenue: Number(row.totalRevenue ?? 0),
          itemsCost,
          profit: itemsRevenue - itemsCost,
          orderCount: Number(row.orderCount ?? 0),
        };
      }),
      transactions: transactionRows.slice(0, transactionsLimit).map((row) => ({
        orderId: row.orderId,
        orderNumber: row.orderNumber,
        productName: row.productName,
        optionName: row.optionName,
        unitPrice: Number(row.unitPrice),
        quantity: Number(row.quantity),
        confirmedAt: row.confirmedAt,
      })),
      transactionsHasMore: transactionRows.length > transactionsLimit,
    };
  }

  // groupKey(= product.groupId ?? product.id) 하나에 묶인 모든 상품(활성+비활성)을 찾아
  // groupKey -> 상품 요약 목록 맵으로 돌려줍니다.
  private async findProductsByGroupKeys(
    groupKeys: string[],
  ): Promise<Map<string, ProductGroupSummaryDto[]>> {
    const products = await this.productRepository.find({
      where: [{ id: In(groupKeys) }, { groupId: In(groupKeys) }],
    });

    const map = new Map<string, ProductGroupSummaryDto[]>();
    for (const product of products) {
      const key = product.groupId ?? product.id;
      const summary: ProductGroupSummaryDto = {
        id: product.id,
        name: product.name,
        isActive: product.isActive,
      };
      map.set(key, [...(map.get(key) ?? []), summary]);
    }
    return map;
  }
}
