'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';

interface AdminOrder {
  id: string;
  status: string;
  totalAmount: number;
}

interface AdminProduct {
  id: string;
  name: string;
  stock: number;
  lowStock: boolean;
}

interface PaginatedProducts {
  items: AdminProduct[];
  total: number;
}

interface RevenuePeriod {
  period: string;
  itemsRevenue: number;
  shippingRevenue: number;
  totalRevenue: number;
  orderCount: number;
  refundCount?: number;
  refundAmount?: number;
}

interface CategoryRevenue {
  category: string;
  revenue: number;
  cost: number;
  profit: number;
  quantitySold: number;
  orderCount: number;
}

interface ProductGroupSummary {
  id: string;
  name: string;
  isActive: boolean;
}

interface ProductGroupRevenue {
  groupKey: string;
  revenue: number;
  quantitySold: number;
  orderCount: number;
  products: ProductGroupSummary[];
}

interface ProductGroupTransaction {
  orderId: string;
  orderNumber: string;
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
  confirmedAt: string | null;
}

interface ProductGroupDetail {
  groupKey: string;
  products: ProductGroupSummary[];
  timeline: RevenuePeriod[];
  transactions: ProductGroupTransaction[];
  transactionsHasMore: boolean;
}

const TRANSACTIONS_PAGE_SIZE = 100;

type Granularity = 'day' | 'month' | 'year';
type ExpandedCard = 'orders' | 'revenue' | 'products' | 'lowStock' | null;
const GRANULARITY_LABELS: Record<Granularity, string> = { day: '일별', month: '월별', year: '연도별' };

export default function DashboardPage(): JSX.Element {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [expandedCard, setExpandedCard] = useState<ExpandedCard>(null);

  const [granularity, setGranularity] = useState<Granularity>('day');
  const [revenue, setRevenue] = useState<RevenuePeriod[]>([]);
  const [isLoadingRevenue, setIsLoadingRevenue] = useState(false);

  const [rankingView, setRankingView] = useState<'product' | 'category'>('product');
  const [productRanking, setProductRanking] = useState<ProductGroupRevenue[]>([]);
  const [isLoadingRanking, setIsLoadingRanking] = useState(false);
  const [categoryRanking, setCategoryRanking] = useState<CategoryRevenue[]>([]);
  const [isLoadingCategoryRanking, setIsLoadingCategoryRanking] = useState(false);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [groupDetail, setGroupDetail] = useState<ProductGroupDetail | null>(null);
  const [transactionsLimit, setTransactionsLimit] = useState(TRANSACTIONS_PAGE_SIZE);
  const [isLoadingMoreTransactions, setIsLoadingMoreTransactions] = useState(false);

  const [productTotal, setProductTotal] = useState(0);
  const [revenueStatTotal, setRevenueStatTotal] = useState(0);

  useEffect(() => {
    apiClient.get<AdminOrder[]>('/api/admin/orders').then((response) => setOrders(response.data));
    // 상품 목록은 관리자 목록 페이지네이션 API를 그대로 쓰되, "등록 상품" 카드는
    // 정확한 전체 개수(total)를 쓰고 "재고 부족" 카드는 최대 100개까지의 상품으로
    // 계산합니다(카탈로그가 이보다 커지면 별도 집계 API가 필요합니다).
    apiClient
      .get<PaginatedProducts>('/api/admin/products', { params: { limit: 100 } })
      .then((response) => {
        setProducts(response.data.items);
        setProductTotal(response.data.total);
      });
    // "매출" 스탯카드는 아래 "기간별 매출" 상세 패널과 동일하게 결제확인(CONFIRMED) 기준
    // 집계 API 결과를 씁니다. 예전에는 order.status만 보고 자체 합산해서, 배송 이후
    // 환불된 주문(order.status는 그대로라 안 걸러짐)이 상세 패널과 다르게 매출로
    // 잡히는 불일치가 있었습니다. year 단위로 묶어 요청해 행 수를 최소화합니다.
    apiClient
      .get<RevenuePeriod[]>('/api/admin/analytics/revenue', { params: { granularity: 'year' } })
      .then((response) => {
        setRevenueStatTotal(response.data.reduce((sum, period) => sum + period.totalRevenue, 0));
      });
  }, []);

  useEffect(() => {
    if (expandedCard !== 'revenue') {
      return;
    }
    setIsLoadingRevenue(true);
    apiClient
      .get<RevenuePeriod[]>('/api/admin/analytics/revenue', { params: { granularity } })
      .then((response) => setRevenue(response.data))
      .finally(() => setIsLoadingRevenue(false));
  }, [expandedCard, granularity]);

  useEffect(() => {
    if (expandedCard !== 'products' || rankingView !== 'product') {
      return;
    }
    setIsLoadingRanking(true);
    apiClient
      .get<ProductGroupRevenue[]>('/api/admin/analytics/products')
      .then((response) => setProductRanking(response.data))
      .finally(() => setIsLoadingRanking(false));
  }, [expandedCard, rankingView]);

  useEffect(() => {
    if (expandedCard !== 'products' || rankingView !== 'category') {
      return;
    }
    setIsLoadingCategoryRanking(true);
    apiClient
      .get<CategoryRevenue[]>('/api/admin/analytics/categories')
      .then((response) => setCategoryRanking(response.data))
      .finally(() => setIsLoadingCategoryRanking(false));
  }, [expandedCard, rankingView]);

  useEffect(() => {
    if (!selectedGroupKey) {
      setGroupDetail(null);
      return;
    }
    setTransactionsLimit(TRANSACTIONS_PAGE_SIZE);
    apiClient
      .get<ProductGroupDetail>(`/api/admin/analytics/products/${selectedGroupKey}`, {
        params: { granularity, transactionsLimit: TRANSACTIONS_PAGE_SIZE },
      })
      .then((response) => setGroupDetail(response.data));
  }, [selectedGroupKey, granularity]);

  // 예전엔 최근 거래 100건으로 고정되어, 거래가 많은 달은 더 볼 방법이 없었습니다.
  const handleLoadMoreTransactions = (): void => {
    if (!selectedGroupKey || isLoadingMoreTransactions) {
      return;
    }
    const nextLimit = transactionsLimit + TRANSACTIONS_PAGE_SIZE;
    setIsLoadingMoreTransactions(true);
    apiClient
      .get<ProductGroupDetail>(`/api/admin/analytics/products/${selectedGroupKey}`, {
        params: { granularity, transactionsLimit: nextLimit },
      })
      .then((response) => {
        setGroupDetail(response.data);
        setTransactionsLimit(nextLimit);
      })
      .finally(() => setIsLoadingMoreTransactions(false));
  };

  // 하드코딩된 임계치 대신, 서버가 실제 설정값(LOW_STOCK_THRESHOLD 환경변수)으로 계산해
  // 내려주는 lowStock 값을 그대로 씁니다. 관리자가 임계치를 바꿔도 화면이 어긋나지 않습니다.
  const lowStockProducts = products.filter((product) => product.lowStock);
  const lowStockCount = lowStockProducts.length;

  const handleToggle = (card: ExpandedCard): void => {
    setExpandedCard((current) => (current === card ? null : card));
    setSelectedGroupKey(null);
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">대시보드</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          label="전체 주문"
          value={`${orders.length}건`}
          isActive={expandedCard === 'orders'}
          onClick={() => handleToggle('orders')}
        />
        <StatCard
          label="매출"
          value={`${revenueStatTotal.toLocaleString()}원`}
          isActive={expandedCard === 'revenue'}
          onClick={() => handleToggle('revenue')}
        />
        <StatCard
          label="등록 상품"
          value={`${productTotal}개`}
          isActive={expandedCard === 'products'}
          onClick={() => handleToggle('products')}
        />
        <StatCard
          label="재고 부족"
          value={`${lowStockCount}개`}
          isActive={expandedCard === 'lowStock'}
          onClick={() => handleToggle('lowStock')}
        />
      </div>

      {expandedCard === 'orders' && (
        <DetailPanel title="주문 상태별 건수">
          <ul className="flex flex-col gap-1 text-sm">
            {Object.entries(
              orders.reduce<Record<string, number>>((acc, order) => {
                acc[order.status] = (acc[order.status] ?? 0) + 1;
                return acc;
              }, {}),
            ).map(([status, count]) => (
              <li key={status} className="flex justify-between border-b border-gray-100 py-1">
                <span>{status}</span>
                <span>{count}건</span>
              </li>
            ))}
          </ul>
        </DetailPanel>
      )}

      {expandedCard === 'lowStock' && (
        <DetailPanel title="재고 부족 상품">
          {lowStockProducts.length === 0 ? (
            <p className="text-sm text-gray-500">재고가 부족한 상품이 없습니다.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {lowStockProducts.map((product) => (
                <li
                  key={product.id}
                  className="flex justify-between border-b border-gray-100 py-1"
                >
                  <span>{product.name}</span>
                  <span className="text-gray-500">남은 재고 {product.stock}개</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/inventory" className="mt-3 inline-block text-xs text-brand-700 underline">
            상품/재고 관리 페이지에서 조정하기
          </Link>
        </DetailPanel>
      )}

      {expandedCard === 'revenue' && (
        <DetailPanel title="기간별 매출">
          <GranularityToggle value={granularity} onChange={setGranularity} />
          {!isLoadingRevenue && revenue.some((row) => row.refundCount) && (
            <p className="mt-2 text-xs text-red-500">
              조회 기간 환불 합계 {revenue.reduce((sum, row) => sum + (row.refundCount ?? 0), 0)}건 ·{' '}
              {revenue.reduce((sum, row) => sum + (row.refundAmount ?? 0), 0).toLocaleString()}원
            </p>
          )}
          {isLoadingRevenue ? (
            <p className="mt-4 text-sm text-gray-400">불러오는 중...</p>
          ) : (
            <RevenueTable rows={revenue} />
          )}
        </DetailPanel>
      )}

      {expandedCard === 'products' && (
        <DetailPanel title="상품/카테고리별 매출 (매출 높은 순)">
          <div className="mb-3 flex gap-1">
            <button
              type="button"
              onClick={() => setRankingView('product')}
              className={`rounded px-3 py-1 text-xs ${
                rankingView === 'product' ? 'bg-brand-600 text-white' : 'border border-gray-300 text-gray-600'
              }`}
            >
              상품별
            </button>
            <button
              type="button"
              onClick={() => setRankingView('category')}
              className={`rounded px-3 py-1 text-xs ${
                rankingView === 'category' ? 'bg-brand-600 text-white' : 'border border-gray-300 text-gray-600'
              }`}
            >
              카테고리별
            </button>
          </div>

          {rankingView === 'category' ? (
            isLoadingCategoryRanking ? (
              <p className="text-sm text-gray-400">불러오는 중...</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {categoryRanking.map((row) => (
                  <li
                    key={row.category}
                    className="flex items-center justify-between rounded px-2 py-2"
                  >
                    <span>
                      {row.category}
                      <span className="ml-1 text-xs text-gray-400">
                        · {row.quantitySold}개 판매 · {row.orderCount}건 · 이익{' '}
                        {row.profit.toLocaleString()}원
                      </span>
                    </span>
                    <span className="font-medium">{row.revenue.toLocaleString()}원</span>
                  </li>
                ))}
                {categoryRanking.length === 0 && (
                  <li className="text-gray-400">입금이 확인된 주문이 아직 없습니다.</li>
                )}
              </ul>
            )
          ) : isLoadingRanking ? (
            <p className="text-sm text-gray-400">불러오는 중...</p>
          ) : (
            <>
              <ul className="flex flex-col gap-1 text-sm">
                {productRanking.map((row) => (
                  <li key={row.groupKey}>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedGroupKey((current) =>
                          current === row.groupKey ? null : row.groupKey,
                        )
                      }
                      className={`flex w-full items-center justify-between rounded px-2 py-2 text-left hover:bg-gray-50 ${
                        selectedGroupKey === row.groupKey ? 'bg-brand-50' : ''
                      }`}
                    >
                      <span>
                        {row.products.map((product) => product.name).join(' / ')}
                        {row.products.some((product) => !product.isActive) && (
                          <span className="ml-1 text-xs text-gray-400">(판매중지 이력 포함)</span>
                        )}
                        <span className="ml-1 text-xs text-gray-400">
                          · {row.quantitySold}개 판매 · {row.orderCount}건
                        </span>
                      </span>
                      <span className="font-medium">{row.revenue.toLocaleString()}원</span>
                    </button>
                    {selectedGroupKey === row.groupKey && groupDetail && (
                      <div className="ml-2 mb-2 rounded border border-gray-200 p-3">
                        <GranularityToggle value={granularity} onChange={setGranularity} />
                        <RevenueTable rows={groupDetail.timeline} className="mt-3" />
                        <p className="mb-1 mt-4 text-xs font-bold text-gray-500">
                          최근 거래 내역
                        </p>
                        <ul className="flex flex-col gap-1 text-xs text-gray-600">
                          {groupDetail.transactions.map((tx, index) => (
                            <li
                              key={`${tx.orderId}-${index}`}
                              className="flex justify-between border-b border-gray-100 py-1"
                            >
                              <span>
                                {tx.confirmedAt
                                  ? new Date(tx.confirmedAt).toLocaleDateString('ko-KR')
                                  : '-'}{' '}
                                · {tx.productName}
                                {tx.optionName ? ` (${tx.optionName})` : ''} · {tx.quantity}개
                              </span>
                              <span>{(tx.unitPrice * tx.quantity).toLocaleString()}원</span>
                            </li>
                          ))}
                          {groupDetail.transactions.length === 0 && (
                            <li className="py-1 text-gray-400">거래 내역이 없습니다.</li>
                          )}
                        </ul>
                        {groupDetail.transactionsHasMore && (
                          <button
                            type="button"
                            onClick={handleLoadMoreTransactions}
                            disabled={isLoadingMoreTransactions}
                            className="mt-2 text-xs text-brand-700 disabled:text-gray-300"
                          >
                            {isLoadingMoreTransactions ? '불러오는 중...' : '더 보기'}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
                {productRanking.length === 0 && (
                  <li className="text-gray-400">입금이 확인된 주문이 아직 없습니다.</li>
                )}
              </ul>
            </>
          )}
        </DetailPanel>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  isActive,
  onClick,
}: {
  label: string;
  value: string;
  isActive: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border p-4 text-left transition-colors ${
        isActive ? 'border-brand-600 bg-brand-50' : 'border-gray-200 hover:bg-gray-50'
      }`}
    >
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </button>
  );
}

function DetailPanel({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="mt-4 rounded-lg border border-gray-200 p-4">
      <h2 className="mb-3 text-sm font-bold text-gray-700">{title}</h2>
      {children}
    </div>
  );
}

function GranularityToggle({
  value,
  onChange,
}: {
  value: Granularity;
  onChange: (value: Granularity) => void;
}): JSX.Element {
  return (
    <div className="flex gap-1">
      {(Object.keys(GRANULARITY_LABELS) as Granularity[]).map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`rounded px-3 py-1 text-xs ${
            value === key ? 'bg-brand-600 text-white' : 'border border-gray-300 text-gray-600'
          }`}
        >
          {GRANULARITY_LABELS[key]}
        </button>
      ))}
    </div>
  );
}

function RevenueTable({ rows, className = '' }: { rows: RevenuePeriod[]; className?: string }): JSX.Element {
  const maxRevenue = Math.max(1, ...rows.map((row) => row.totalRevenue));

  if (rows.length === 0) {
    return <p className={`text-sm text-gray-400 ${className}`}>해당 기간의 매출 데이터가 없습니다.</p>;
  }

  return (
    <ul className={`flex flex-col gap-2 ${className}`}>
      {rows.map((row) => (
        <li key={row.period} className="text-sm">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-gray-600">{row.period}</span>
            <span className="font-medium">
              {row.totalRevenue.toLocaleString()}원{' '}
              <span className="text-xs text-gray-400">({row.orderCount}건)</span>
            </span>
          </div>
          <div className="h-2 w-full rounded bg-gray-100">
            <div
              className="h-2 rounded bg-brand-500"
              style={{ width: `${(row.totalRevenue / maxRevenue) * 100}%` }}
            />
          </div>
          {!!row.refundCount && (
            <p className="mt-1 text-right text-xs text-red-500">
              환불 {row.refundCount}건 · {(row.refundAmount ?? 0).toLocaleString()}원
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
