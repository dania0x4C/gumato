import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Review } from './domain/review.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { OrderStatus } from '../order/domain/order-status.enum';
import { CreateReviewDto } from './dto/create-review.dto';
import { ProductReviewsResponseDto } from './dto/product-reviews-response.dto';
import { toReviewResponseDto } from './dto/review-response.dto';
import { AdminReviewQueryDto } from './dto/admin-review-query.dto';
import { AuditLogService } from '../audit-log/audit-log.service';

export interface PaginatedReviews {
  items: Review[];
  total: number;
}

@Injectable()
export class ReviewService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    private readonly auditLogService: AuditLogService,
  ) {}

  async findAllForProduct(productId: string): Promise<ProductReviewsResponseDto> {
    const reviews = await this.reviewRepository.find({
      where: { product: { id: productId } },
      order: { createdAt: 'DESC' },
    });

    const totalCount = reviews.length;
    const averageRating =
      totalCount === 0 ? 0 : reviews.reduce((sum, review) => sum + review.rating, 0) / totalCount;

    return {
      reviews: reviews.map(toReviewResponseDto),
      averageRating: Math.round(averageRating * 10) / 10,
      totalCount,
    };
  }

  // 관리자가 허위/악성 리뷰를 찾아 삭제할 수 있으려면 목록 조회 자체가 있어야 하는데,
  // 지금까지는 삭제(DELETE) API만 있고 그 대상을 찾을 방법이 없었습니다. 최신순으로
  // 전체 리뷰를 보여줍니다(신고 대응은 최근 작성분이 가장 우선순위가 높음).
  async findAllForAdmin(query: AdminReviewQueryDto): Promise<PaginatedReviews> {
    const [items, total] = await this.reviewRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return { items, total };
  }

  async create(userId: string, dto: CreateReviewDto): Promise<Review> {
    // 배송까지 완료된 실구매자만 리뷰를 남길 수 있도록 해서 허위 리뷰를 막습니다.
    const hasDeliveredPurchase = await this.orderItemRepository
      .createQueryBuilder('orderItem')
      .innerJoin('orderItem.order', 'order')
      .where('order.user_id = :userId', { userId })
      .andWhere('orderItem.product_id = :productId', { productId: dto.productId })
      .andWhere('order.status = :status', { status: OrderStatus.DELIVERED })
      .getExists();

    if (!hasDeliveredPurchase) {
      throw new BadRequestException('배송이 완료된 구매 건에 대해서만 리뷰를 작성할 수 있습니다.');
    }

    const existing = await this.reviewRepository.findOne({
      where: { product: { id: dto.productId }, user: { id: userId } },
    });
    if (existing) {
      throw new ConflictException('이미 이 상품에 리뷰를 작성하셨습니다.');
    }

    const review = this.reviewRepository.create({
      product: { id: dto.productId },
      user: { id: userId },
      rating: dto.rating,
      content: dto.content,
      imageUrls: dto.imageUrls ?? null,
    });
    const saved = await this.reviewRepository.save(review);
    // save()는 전달받은 관계를 그대로 반환할 뿐 eager 관계를 다시 조회하지 않으므로,
    // user.name 등 마스킹에 필요한 필드를 채우기 위해 다시 조회합니다.
    return this.findByIdOrFail(saved.id);
  }

  async remove(userId: string, reviewId: string): Promise<void> {
    const review = await this.findByIdOrFail(reviewId);
    if (review.user.id !== userId) {
      throw new ForbiddenException('본인이 작성한 리뷰만 삭제할 수 있습니다.');
    }
    await this.reviewRepository.delete(reviewId);
  }

  async removeAsAdmin(reviewId: string, actorEmail: string): Promise<void> {
    await this.findByIdOrFail(reviewId);
    await this.reviewRepository.delete(reviewId);
    await this.auditLogService.record('review.delete', actorEmail, reviewId);
  }

  private async findByIdOrFail(reviewId: string): Promise<Review> {
    const review = await this.reviewRepository.findOne({ where: { id: reviewId } });
    if (!review) {
      throw new NotFoundException('리뷰를 찾을 수 없습니다.');
    }
    return review;
  }
}
