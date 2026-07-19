import { Review } from '../domain/review.entity';

// 관리자는 신고 대응/문의 확인을 위해 마스킹 없이 작성자 이메일을 그대로 봅니다
// (공개 API의 ReviewResponseDto는 이름을 마스킹해서 노출합니다).
export interface AdminReviewResponseDto {
  id: string;
  productId: string;
  productName: string;
  reviewerEmail: string;
  reviewerName: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: Date;
}

export interface AdminPaginatedReviewsResponseDto {
  items: AdminReviewResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const toAdminReviewResponseDto = (review: Review): AdminReviewResponseDto => ({
  id: review.id,
  productId: review.product.id,
  productName: review.product.name,
  reviewerEmail: review.user.email,
  reviewerName: review.user.name,
  rating: review.rating,
  content: review.content,
  imageUrls: review.imageUrls ?? [],
  createdAt: review.createdAt,
});
