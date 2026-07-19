import { Body, Controller, Delete, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ReviewService } from './review.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { CreateReviewUploadUrlDto } from './dto/create-review-upload-url.dto';
import { ProductReviewsResponseDto } from './dto/product-reviews-response.dto';
import { ReviewResponseDto, toReviewResponseDto } from './dto/review-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import {
  STORAGE_SERVICE,
  StorageService,
  UploadUrlResult,
} from '../../core/storage/storage.interface';

@Controller('api')
export class ReviewController {
  constructor(
    private readonly reviewService: ReviewService,
    @Inject(STORAGE_SERVICE) private readonly storageService: StorageService,
  ) {}

  // 회원(리뷰 작성 가능한 실구매자)이라면 누구나 쓸 수 있어야 해서, 관리자 전용인
  // /api/admin/products/uploads/presign과 별도로 둡니다.
  @Post('reviews/uploads/presign')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async createUploadUrl(@Body() dto: CreateReviewUploadUrlDto): Promise<UploadUrlResult> {
    return this.storageService.createUploadUrl(dto.fileName, dto.contentType, dto.fileSize);
  }

  @Get('products/:productId/reviews')
  async findAllForProduct(
    @Param('productId') productId: string,
  ): Promise<ProductReviewsResponseDto> {
    return this.reviewService.findAllForProduct(productId);
  }

  @Post('reviews')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateReviewDto,
  ): Promise<ReviewResponseDto> {
    const review = await this.reviewService.create(currentUser.userId, dto);
    return toReviewResponseDto(review);
  }

  @Delete('reviews/:id')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ success: boolean }> {
    await this.reviewService.remove(currentUser.userId, id);
    return { success: true };
  }
}
