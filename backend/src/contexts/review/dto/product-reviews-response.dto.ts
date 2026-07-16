import { ReviewResponseDto } from './review-response.dto';

export interface ProductReviewsResponseDto {
  reviews: ReviewResponseDto[];
  averageRating: number;
  totalCount: number;
}
