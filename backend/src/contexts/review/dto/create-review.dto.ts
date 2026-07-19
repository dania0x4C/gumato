import { IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateReviewDto {
  @IsString()
  @IsNotEmpty({ message: '상품 정보가 올바르지 않습니다.' })
  productId: string;

  @IsInt({ message: '별점은 정수여야 합니다.' })
  @Min(1, { message: '별점은 1점 이상이어야 합니다.' })
  @Max(5, { message: '별점은 5점 이하여야 합니다.' })
  rating: number;

  @IsString()
  @MinLength(2, { message: '리뷰 내용은 2자 이상 입력해주세요.' })
  @MaxLength(1000, { message: '리뷰 내용은 1000자 이하여야 합니다.' })
  content: string;
}
