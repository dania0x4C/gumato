import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { apiClient } from '@/lib/api-client';
import DashboardPage from './page';

jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn() },
}));

const mockedGet = apiClient.get as jest.Mock;

// 관리자 상품 목록 API가 배열에서 {items, total, ...} 페이지네이션 응답으로 바뀌었는데
// 대시보드가 여전히 배열로 취급해 .filter()/.length에서 클라이언트 예외가 났던 회귀를
// 방지하기 위한 테스트입니다.
describe('DashboardPage', () => {
  beforeEach(() => {
    mockedGet.mockImplementation((url: string) => {
      if (url === '/api/admin/orders') {
        return Promise.resolve({
          data: [
            { id: 'order-1', status: 'PAID', totalAmount: 10000 },
            { id: 'order-2', status: 'PENDING_PAYMENT', totalAmount: 5000 },
          ],
        });
      }
      if (url === '/api/admin/products') {
        return Promise.resolve({
          data: {
            items: [
              { id: 'p1', name: '당근', stock: 2, lowStock: true },
              { id: 'p2', name: '양파', stock: 20, lowStock: false },
            ],
            total: 37,
          },
        });
      }
      if (url === '/api/admin/analytics/revenue') {
        return Promise.resolve({
          data: [
            { period: '2025', itemsRevenue: 8000, shippingRevenue: 1000, totalRevenue: 9000, orderCount: 1 },
            { period: '2026', itemsRevenue: 2000, shippingRevenue: 0, totalRevenue: 2000, orderCount: 1 },
          ],
        });
      }
      return Promise.reject(new Error(`unexpected url: ${url}`));
    });
  });

  it('상품 목록 페이지네이션 응답(items/total)을 올바르게 처리해 카드에 표시한다', async () => {
    render(<DashboardPage />);

    // "등록 상품" 카드는 조회된 페이지의 개수(items.length)가 아니라 전체 개수(total)를 써야 합니다.
    await waitFor(() => expect(screen.getByText('37개')).toBeInTheDocument());

    // "재고 부족" 카드는 서버가 계산해 내려주는 lowStock 값만 셉니다. (p1: lowStock=true, p2: false)
    expect(screen.getByText('1개')).toBeInTheDocument();
  });

  it('재고 부족 카드를 펼치면 어떤 상품인지 이름과 남은 재고를 보여준다', async () => {
    render(<DashboardPage />);
    await waitFor(() => expect(screen.getByText('1개')).toBeInTheDocument());

    fireEvent.click(screen.getByText('재고 부족'));

    expect(await screen.findByText('당근')).toBeInTheDocument();
    expect(screen.getByText('남은 재고 2개')).toBeInTheDocument();
    expect(screen.queryByText('양파')).not.toBeInTheDocument();
  });

  it('전체 주문 카드는 주문 배열의 길이를 표시한다', async () => {
    render(<DashboardPage />);

    await waitFor(() => expect(screen.getByText('2건')).toBeInTheDocument());
  });

  // "매출" 스탯카드가 주문(order.status)을 자체 합산하면, 배송 이후 환불된 주문처럼
  // order.status는 그대로인데 매출에서는 빠져야 하는 경우를 놓칩니다. 결제확인(CONFIRMED)
  // 기준 집계 API(기간별 매출 패널과 동일한 소스)의 합계를 표시해야 합니다.
  it('매출 카드는 주문 목록이 아니라 결제확인 기준 집계(analytics/revenue) 합계를 표시한다', async () => {
    render(<DashboardPage />);

    // orders 응답 기준 합계(10,000원)가 아니라 analytics/revenue 응답 기준 합계(11,000원)여야 함
    await waitFor(() => expect(screen.getByText('11,000원')).toBeInTheDocument());
    expect(screen.queryByText('10,000원')).not.toBeInTheDocument();
  });
});
