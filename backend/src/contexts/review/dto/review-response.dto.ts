import { Review } from '../domain/review.entity';

export interface ReviewResponseDto {
  id: string;
  userId: string;
  reviewerName: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: Date;
  // 재구매 후 리뷰를 재작성하면 createdAt은 최초 작성일 그대로 유지되므로, "수정됨"
  // 표시를 하려면 별도로 마지막 수정 시각이 필요합니다.
  updatedAt: Date;
}

// 개인정보 보호를 위해 작성자 이름은 부분 마스킹해서 노출합니다. (예: 홍길동 -> 홍*동)
const maskName = (name: string): string => {
  if (name.length <= 1) {
    return name;
  }
  if (name.length === 2) {
    return `${name[0]}*`;
  }
  return `${name[0]}${'*'.repeat(name.length - 2)}${name[name.length - 1]}`;
};

export const toReviewResponseDto = (review: Review): ReviewResponseDto => ({
  id: review.id,
  userId: review.user.id,
  reviewerName: maskName(review.user.name),
  rating: review.rating,
  content: review.content,
  imageUrls: review.imageUrls ?? [],
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
});
