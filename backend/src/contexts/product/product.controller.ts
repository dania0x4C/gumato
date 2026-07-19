import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ProductService } from './product.service';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ReviewService } from '../review/review.service';
import { ProductResponseDto, toProductResponseDto } from './dto/product-response.dto';
import { PaginatedProductsResponseDto } from './dto/paginated-products-response.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import { SubscribeRestockDto } from './dto/subscribe-restock.dto';
import { ConfirmRestockSubscriptionDto } from './dto/confirm-restock-subscription.dto';

@Controller('api/products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly restockSubscriptionService: RestockSubscriptionService,
    private readonly reviewService: ReviewService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  async findAll(@Query() query: ProductQueryDto): Promise<PaginatedProductsResponseDto> {
    const { items, total } = await this.productService.findAllActive(query);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    const ratingSummaries = await this.reviewService.getRatingSummaries(
      items.map((item) => item.id),
    );
    return {
      items: items.map((item) =>
        toProductResponseDto(item, lowStockThreshold, ratingSummaries.get(item.id)),
      ),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  // :id 라우트보다 먼저 선언해야 합니다. 그렇지 않으면 "categories"가 상품 id로 잘못 매칭됩니다.
  @Get('categories')
  async findCategories(): Promise<string[]> {
    return this.productService.findActiveCategories();
  }

  // 이 역시 :id 라우트보다 먼저 선언합니다.
  @Post('restock-subscriptions/confirm')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async confirmRestockSubscription(
    @Body() dto: ConfirmRestockSubscriptionDto,
  ): Promise<{ success: boolean }> {
    await this.restockSubscriptionService.confirm(dto.token);
    return { success: true };
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ProductResponseDto> {
    const product = await this.productService.findActiveByIdOrFail(id);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    const ratingSummaries = await this.reviewService.getRatingSummaries([product.id]);
    return toProductResponseDto(product, lowStockThreshold, ratingSummaries.get(product.id));
  }

  @Post(':id/restock-subscriptions')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async subscribeRestock(
    @Param('id') id: string,
    @Body() dto: SubscribeRestockDto,
  ): Promise<{ success: boolean }> {
    await this.restockSubscriptionService.subscribe(id, dto.productOptionId, dto.contact);
    return { success: true };
  }
}
