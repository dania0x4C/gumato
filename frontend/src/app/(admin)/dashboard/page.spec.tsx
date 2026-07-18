import { render, screen, waitFor } from '@testing-library/react';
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
              { id: 'p1', stock: 2 },
              { id: 'p2', stock: 20 },
            ],
            total: 37,
          },
        });
      }
      return Promise.reject(new Error(`unexpected url: ${url}`));
    });
  });

  it('상품 목록 페이지네이션 응답(items/total)을 올바르게 처리해 카드에 표시한다', async () => {
    render(<DashboardPage />);

    // "등록 상품" 카드는 조회된 페이지의 개수(items.length)가 아니라 전체 개수(total)를 써야 합니다.
    await waitFor(() => expect(screen.getByText('37개')).toBeInTheDocument());

    // "재고 부족" 카드는 조회된 상품 중 임계치(5) 이하인 것만 셉니다. (p1: 재고 2 -> 부족, p2: 재고 20 -> 정상)
    expect(screen.getByText('1개')).toBeInTheDocument();
  });

  it('전체 주문 카드는 주문 배열의 길이를 표시한다', async () => {
    render(<DashboardPage />);

    await waitFor(() => expect(screen.getByText('2건')).toBeInTheDocument());
  });
});
