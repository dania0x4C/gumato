export interface RevenuePeriodDto {
  period: string;
  itemsRevenue: number;
  shippingRevenue: number;
  totalRevenue: number;
  // itemsRevenue - itemsCost. 배송비는 원가 개념이 없어 마진 계산에서 제외합니다.
  itemsCost: number;
  profit: number;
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
}
