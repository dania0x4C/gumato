export interface RevenuePeriodDto {
  period: string;
  itemsRevenue: number;
  shippingRevenue: number;
  totalRevenue: number;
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
