'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { useAuthStore } from '@/store/auth-store';

interface Review {
  id: string;
  userId: string;
  reviewerName: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: string;
  updatedAt: string;
}

const MAX_REVIEW_IMAGES = 3;

interface ProductReviewsData {
  reviews: Review[];
  averageRating: number;
  totalCount: number;
}

export function ProductReviews({ productId }: { productId: string }): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const [data, setData] = useState<ProductReviewsData | null>(null);
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = (): void => {
    apiClient
      .get<ProductReviewsData>(`/api/products/${productId}/reviews`)
      .then((response) => setData(response.data));
  };

  useEffect(loadReviews, [productId]);

  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (imageUrls.length >= MAX_REVIEW_IMAGES) {
      setError(`사진은 최대 ${MAX_REVIEW_IMAGES}장까지 첨부할 수 있습니다.`);
      return;
    }
    setError(null);
    setIsUploadingImage(true);
    try {
      const { data } = await apiClient.post<{ uploadUrl: string; fileUrl: string }>(
        '/api/reviews/uploads/presign',
        { fileName: file.name, contentType: file.type, fileSize: file.size },
      );
      // presigned URL은 서명에 포함된 헤더만 허용하므로, 인증 토큰이 붙는 apiClient 대신 순수 fetch로 업로드합니다.
      await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      setImageUrls((current) => [...current, data.fileUrl]);
    } catch (err) {
      setError(getErrorMessage(err, '사진 업로드에 실패했습니다.'));
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await apiClient.post('/api/reviews', {
        productId,
        rating,
        content,
        imageUrls: imageUrls.length > 0 ? imageUrls : undefined,
      });
      setContent('');
      setRating(5);
      setImageUrls([]);
      loadReviews();
    } catch (err) {
      setError(getErrorMessage(err, '리뷰 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (reviewId: string): Promise<void> => {
    if (!window.confirm('리뷰를 삭제하시겠습니까?')) {
      return;
    }
    try {
      await apiClient.delete(`/api/reviews/${reviewId}`);
      loadReviews();
    } catch (err) {
      setError(getErrorMessage(err, '리뷰 삭제에 실패했습니다.'));
    }
  };

  return (
    <section className="mt-12 border-t border-gray-200 pt-8">
      <h2 className="mb-4 text-lg font-bold">
        리뷰{data ? ` (${data.totalCount})` : ''}
        {data && data.totalCount > 0 && (
          <span className="ml-2 text-brand-700">★ {data.averageRating}</span>
        )}
      </h2>

      {user ? (
        <form onSubmit={handleSubmit} className="mb-6 flex flex-col gap-2 rounded border border-gray-200 p-4">
          <select
            value={rating}
            onChange={(event) => setRating(Number(event.target.value))}
            className="w-32 rounded border border-gray-300 px-3 py-2 text-sm"
          >
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>
                {'★'.repeat(value)} ({value}점)
              </option>
            ))}
          </select>
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="상품은 어떠셨나요? (배송완료된 구매 건만 작성 가능합니다)"
            className="rounded border border-gray-300 px-3 py-2 text-sm"
            rows={3}
            maxLength={1000}
            required
          />
          <div className="flex flex-wrap items-center gap-2">
            {imageUrls.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt="첨부한 리뷰 사진" className="h-16 w-16 rounded object-cover" />
            ))}
            {imageUrls.length < MAX_REVIEW_IMAGES && (
              <label className="flex h-16 w-16 cursor-pointer items-center justify-center rounded border border-dashed border-gray-300 text-xs text-gray-400">
                {isUploadingImage ? '업로드중' : '사진 추가'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleImageSelect}
                  disabled={isUploadingImage}
                  className="hidden"
                />
              </label>
            )}
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="self-start rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
          >
            {isSubmitting ? '등록 중...' : '리뷰 등록'}
          </button>
          {error && <p className="text-sm text-red-500">{error}</p>}
        </form>
      ) : (
        <p className="mb-6 text-sm text-gray-500">로그인 후 구매하신 상품에 리뷰를 남길 수 있어요.</p>
      )}

      <ul className="flex flex-col gap-3">
        {data?.reviews.map((review) => (
          <li key={review.id} className="rounded border border-gray-200 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium">{review.reviewerName}</span>
              <span className="text-brand-700">{'★'.repeat(review.rating)}</span>
            </div>
            <p className="mt-1 text-gray-700">{review.content}</p>
            {review.imageUrls.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {review.imageUrls.map((url) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={url}
                    src={url}
                    alt={`${review.reviewerName}님이 첨부한 사진`}
                    className="h-20 w-20 rounded object-cover"
                  />
                ))}
              </div>
            )}
            <div className="mt-1 flex items-center justify-between">
              <p className="text-xs text-gray-400">
                {new Date(review.createdAt).toLocaleDateString('ko-KR')}
                {/* 재구매 후 재작성된 리뷰는 createdAt이 최초 작성일 그대로라, 수정 여부를
                    별도로 표시하지 않으면 마치 리뷰가 조작된 것처럼 보일 수 있습니다. */}
                {new Date(review.updatedAt).getTime() > new Date(review.createdAt).getTime() && (
                  <span> (재구매 후 수정됨)</span>
                )}
              </p>
              {user && user.id === review.userId && (
                <button
                  type="button"
                  onClick={() => handleDelete(review.id)}
                  className="text-xs text-gray-400 underline"
                >
                  삭제
                </button>
              )}
            </div>
          </li>
        ))}
        {data && data.reviews.length === 0 && (
          <p className="text-sm text-gray-500">아직 작성된 리뷰가 없습니다.</p>
        )}
      </ul>
    </section>
  );
}
