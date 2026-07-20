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

export interface RatingSummary {
  averageRating: number;
  reviewCount: number;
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

  // 상품 목록/카드에 평점을 함께 보여주기 위한 집계입니다. 상품마다 리뷰를 따로
  // 조회하면 N+1이 되므로, 한 페이지에 필요한 상품 ID를 모아 한 번에 집계합니다.
  async getRatingSummaries(productIds: string[]): Promise<Map<string, RatingSummary>> {
    const summaries = new Map<string, RatingSummary>();
    if (productIds.length === 0) {
      return summaries;
    }

    const rows = await this.reviewRepository
      .createQueryBuilder('review')
      .select('review.product_id', 'productId')
      .addSelect('AVG(review.rating)', 'averageRating')
      .addSelect('COUNT(*)', 'reviewCount')
      .where('review.product_id IN (:...productIds)', { productIds })
      .groupBy('review.product_id')
      .getRawMany<{ productId: string; averageRating: string; reviewCount: string }>();

    for (const row of rows) {
      summaries.set(row.productId, {
        averageRating: Math.round(Number(row.averageRating) * 10) / 10,
        reviewCount: Number(row.reviewCount),
      });
    }
    return summaries;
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
    // 실구매자만 리뷰를 남길 수 있도록 해서 허위 리뷰를 막습니다. 배송완료까지 기다리게
    // 하면 그 사이 배송 상태를 관리자가 추적해야 해서(택배사 API 없이는 정확한 배송완료
    // 시점을 알 수 없음) 대신 결제가 확인된 시점(PAID 이상) 기준으로 완화했습니다.
    const hasEligiblePurchase = await this.hasEligiblePurchaseSince(userId, dto.productId);
    if (!hasEligiblePurchase) {
      throw new BadRequestException('결제가 완료된 구매 건에 대해서만 리뷰를 작성할 수 있습니다.');
    }

    const existing = await this.reviewRepository.findOne({
      where: { product: { id: dto.productId }, user: { id: userId } },
    });

    if (existing) {
      // 재구매 후에는 리뷰를 다시 쓸 수 있도록 허용합니다. 지난 리뷰 작성/수정 이후 새로
      // 주문해 결제까지 확인된 건이 있어야만 재작성으로 인정합니다(단순 재시도 방지).
      const hasNewEligiblePurchase = await this.hasEligiblePurchaseSince(
        userId,
        dto.productId,
        existing.updatedAt,
      );
      if (!hasNewEligiblePurchase) {
        throw new ConflictException(
          '이미 이 상품에 리뷰를 작성하셨습니다. 재구매 후 결제가 확인되면 리뷰를 다시 쓸 수 있어요.',
        );
      }

      existing.rating = dto.rating;
      existing.content = dto.content;
      existing.imageUrls = dto.imageUrls ?? null;
      await this.reviewRepository.save(existing);
      return this.findByIdOrFail(existing.id);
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

  // 결제 확인(PAID) 이후 상태(PREPARING/SHIPPED/DELIVERED)면 실구매로 인정합니다.
  // PENDING_PAYMENT(입금 전)와 CANCELED만 제외합니다.
  private static readonly ELIGIBLE_STATUSES = [
    OrderStatus.PAID,
    OrderStatus.PREPARING,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
  ];

  private async hasEligiblePurchaseSince(
    userId: string,
    productId: string,
    since?: Date,
  ): Promise<boolean> {
    const qb = this.orderItemRepository
      .createQueryBuilder('orderItem')
      .innerJoin('orderItem.order', 'order')
      .where('order.user_id = :userId', { userId })
      .andWhere('orderItem.product_id = :productId', { productId })
      .andWhere('order.status IN (:...statuses)', { statuses: ReviewService.ELIGIBLE_STATUSES });
    if (since) {
      // deliveredAt은 더 이상 채워지지 않으므로(배송완료 자동/수동 추적 폐지), 주문 생성
      // 시점을 재구매 판단 기준으로 씁니다 — 어차피 결제 확인은 주문 생성 이후에만
      // 일어나므로, "이 시점 이후 만든 주문이 결제까지 확인됐는지"로도 재구매를 정확히
      // 가려낼 수 있습니다.
      qb.andWhere('order.createdAt > :since', { since });
    }
    return qb.getExists();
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
