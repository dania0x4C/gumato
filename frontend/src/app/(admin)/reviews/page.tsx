'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { Pagination } from '@/components/pagination';

interface AdminReview {
  id: string;
  productId: string;
  productName: string;
  reviewerEmail: string;
  reviewerName: string;
  rating: number;
  content: string;
  createdAt: string;
}

interface PaginatedReviews {
  items: AdminReview[];
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 20;

export default function AdminReviewsPage(): JSX.Element {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = (targetPage = page): void => {
    apiClient
      .get<PaginatedReviews>('/api/admin/reviews', { params: { limit: PAGE_SIZE, page: targetPage } })
      .then((response) => {
        setReviews(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
      });
  };

  useEffect(() => {
    loadReviews(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleDelete = async (review: AdminReview): Promise<void> => {
    if (
      !window.confirm(
        `"${review.productName}" 상품의 ${review.reviewerName} 리뷰를 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await apiClient.delete(`/api/admin/reviews/${review.id}`);
      loadReviews(page);
    } catch (err) {
      setError(getErrorMessage(err, '리뷰 삭제에 실패했습니다.'));
    }
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">리뷰 관리</h1>
      <p className="mb-6 text-sm text-gray-500">
        최신 작성순으로 전체 리뷰를 보여줍니다. 허위/악성 리뷰는 강제로 삭제할 수 있습니다. (전체{' '}
        {total}건)
      </p>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="py-2">상품</th>
              <th>작성자</th>
              <th>별점</th>
              <th>내용</th>
              <th>작성일</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {reviews.map((review) => (
              <tr key={review.id} className="border-b border-gray-100 align-top">
                <td className="max-w-[10rem] truncate py-2">{review.productName}</td>
                <td className="max-w-[10rem]">
                  <div>{review.reviewerName}</div>
                  <div className="text-xs text-gray-400">{review.reviewerEmail}</div>
                </td>
                <td>{'★'.repeat(review.rating)}</td>
                <td className="max-w-sm whitespace-pre-wrap">{review.content}</td>
                <td className="whitespace-nowrap text-gray-500">
                  {new Date(review.createdAt).toLocaleDateString('ko-KR')}
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => handleDelete(review)}
                    className="text-xs text-red-500"
                  >
                    강제삭제
                  </button>
                </td>
              </tr>
            ))}
            {reviews.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-sm text-gray-500">
                  등록된 리뷰가 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}
