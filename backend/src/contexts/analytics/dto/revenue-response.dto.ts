export interface RevenuePeriodDto {
  period: string;
  itemsRevenue: number;
  shippingRevenue: number;
  totalRevenue: number;
  // itemsRevenue - itemsCost. 배송비는 원가 개념이 없어 마진 계산에서 제외합니다.
  itemsCost: number;
  profit: number;
  orderCount: number;
  // 이 기간에 "환불된"(payment.refundedAt 기준) 건수/금액입니다. 매출과는 별개 시점
  // 기준이라 같은 period의 매출과 직접 상계되는 값은 아니며, 참고용 지표입니다.
  // 상품 그룹 상세(timeline)에서는 주문 단위 환불을 상품별로 정확히 배분할 수 없어
  // 계산하지 않으므로 optional입니다(전체 매출 조회에서는 항상 채워집니다).
  refundCount?: number;
  refundAmount?: number;
}

export interface CategoryRevenueDto {
  category: string;
  revenue: number;
  cost: number;
  profit: number;
  quantitySold: number;
  orderCount: number;
}

export interface ProductGroupSummaryDto {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ProductGroupRevenueDto {
  groupKey: string;
  revenue: number;
  cost: number;
  profit: number;
  quantitySold: number;
  orderCount: number;
  products: ProductGroupSummaryDto[];
}

export interface ProductGroupTransactionDto {
  orderId: string;
  orderNumber: string;
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
  confirmedAt: Date | null;
}

export interface ProductGroupDetailDto {
  groupKey: string;
  products: ProductGroupSummaryDto[];
  timeline: RevenuePeriodDto[];
  transactions: ProductGroupTransactionDto[];
  // 예전엔 100건으로 조용히 잘려서 거래가 많은 달에는 더 있는지조차 알 수
  // 없었습니다. 하드컷으로 숨기지 않고 "더 보기"를 제공할 수 있게 합니다.
  transactionsHasMore: boolean;
}
