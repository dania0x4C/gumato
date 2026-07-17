import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ReviewService } from './review.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { ProductReviewsResponseDto } from './dto/product-reviews-response.dto';
import { ReviewResponseDto, toReviewResponseDto } from './dto/review-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

@Controller('api')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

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
