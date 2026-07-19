import { Review } from '../domain/review.entity';

export interface ReviewResponseDto {
  id: string;
  userId: string;
  reviewerName: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: Date;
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
});
