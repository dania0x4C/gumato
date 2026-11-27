import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsOrder, FindOptionsWhere, Like, Repository } from 'typeorm';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import { ProductSortOption } from './dto/product-sort-option.enum';
import { AdminProductQueryDto } from './dto/admin-product-query.dto';
import { CreateProductOptionDto } from './dto/create-product-option.dto';
import { UpdateProductOptionDto } from './dto/update-product-option.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import { StockMovementService } from './stock-movement.service';
import { ADJUSTMENT_REASON_DIRECTION, StockMovementReason } from './domain/stock-movement.entity';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import * as Sentry from '@sentry/nestjs';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ProductPriceHistoryService } from './product-price-history.service';
import { CAPTURED_PAYMENT_STATUSES } from '../payment/domain/payment-status.enum';

export interface PaginatedProducts {
  items: Product[];
  total: number;
}

@Injectable()
export class ProductService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductOption)
    private readonly productOptionRepository: Repository<ProductOption>,
    private readonly auditLogService: AuditLogService,
    private readonly stockMovementService: StockMovementService,
    private readonly restockSubscriptionService: RestockSubscriptionService,
    private readonly productPriceHistoryService: ProductPriceHistoryService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async findAllActive(query: ProductQueryDto): Promise<PaginatedProducts> {
    if (query.sort === ProductSortOption.POPULARITY) {
      return this.findAllActiveByPopularity(query);
    }
    if (query.search) {
      return this.searchActiveByRelevance(query);
    }

    const baseWhere: FindOptionsWhere<Product> = { isActive: true };
    if (query.category) {
      baseWhere.category = query.category;
    }

    const [items, total] = await this.productRepository.findAndCount({
      where: baseWhere,
      order: this.resolvePriceOrDefaultOrder(query.sort),
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return { items, total };
  }

  private resolvePriceOrDefaultOrder(sort?: ProductSortOption): FindOptionsOrder<Product> {
    if (sort === ProductSortOption.PRICE_ASC) {
      return { price: 'ASC' };
    }
    if (sort === ProductSortOption.PRICE_DESC) {
      return { price: 'DESC' };
    }
    return { createdAt: 'DESC' };
  }

  // 상품명/설명 FULLTEXT 인덱스(ngram)를 이용해 관련도 순으로 정렬합니다.
  // 단순 포함 여부(LIKE)와 달리, 검색어가 많이/집중적으로 등장하는 상품이 위로 올라옵니다.
  // 단, 가격순 정렬을 함께 요청한 경우에는 검색 중에도 가격 정렬이 우선합니다.
  private async searchActiveByRelevance(query: ProductQueryDto): Promise<PaginatedProducts> {
    const relevance =
      'MATCH(product.name, product.description) AGAINST (:search IN NATURAL LANGUAGE MODE)';

    const qb = this.productRepository
      .createQueryBuilder('product')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere(relevance, { search: query.search });

    if (query.category) {
      qb.andWhere('product.category = :category', { category: query.category });
    }

    if (query.sort === ProductSortOption.PRICE_ASC) {
      qb.orderBy('product.price', 'ASC');
    } else if (query.sort === ProductSortOption.PRICE_DESC) {
      qb.orderBy('product.price', 'DESC');
    } else {
      qb.orderBy(relevance, 'DESC');
    }

    const [items, total] = await qb
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return { items, total };
  }

  // "인기순"은 결제 확인(CONFIRMED, 부분환불 포함)된 주문의 실제 판매 수량 합계 기준입니다. 상관 서브쿼리로
  // 계산해서 LEFT JOIN + GROUP BY로 인한 페이지네이션 카운트 왜곡(COUNT DISTINCT 필요 등)을 피합니다.
  private async findAllActiveByPopularity(query: ProductQueryDto): Promise<PaginatedProducts> {
    const soldQuantityExpr = `(
      SELECT COALESCE(SUM(item.quantity), 0)
      FROM order_items item
      INNER JOIN payments payment ON payment.order_id = item.order_id
      WHERE item.product_id = product.id AND payment.status IN (:...paymentStatuses)
    )`;

    const qb = this.productRepository
      .createQueryBuilder('product')
      .where('product.isActive = :isActive', { isActive: true })
      .setParameter('paymentStatuses', CAPTURED_PAYMENT_STATUSES)
      .orderBy(soldQuantityExpr, 'DESC')
      .addOrderBy('product.createdAt', 'DESC');

    if (query.category) {
      qb.andWhere('product.category = :category', { category: query.category });
    }
    if (query.search) {
      qb.andWhere(
        'MATCH(product.name, product.description) AGAINST (:search IN NATURAL LANGUAGE MODE)',
        { search: query.search },
      );
    }

    const [items, total] = await qb
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return { items, total };
  }

  async findAllForAdmin(
    query: AdminProductQueryDto = { page: 1, limit: 50 },
  ): Promise<PaginatedProducts> {
    const where: FindOptionsWhere<Product> | undefined = query.search
      ? { name: Like(`%${query.search}%`) }
      : undefined;
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const [items, total] = await this.productRepository.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total };
  }

  async findByIdOrFail(id: string): Promise<Product> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('상품을 찾을 수 없습니다.');
    }
    return product;
  }

  async findActiveByIdOrFail(id: string): Promise<Product> {
    const product = await this.productRepository.findOne({ where: { id }, relations: ['options'] });
    if (!product || !product.isActive) {
      throw new NotFoundException('상품을 찾을 수 없습니다.');
    }
    return product;
  }

  // 홈 화면 카테고리 탐색 탭에 씁니다. 카테고리는 관리자가 상품 등록 시 자유 입력하는
  // 값이라 고정 목록이 없어, 판매중인 상품에 실제로 쓰이는 값만 동적으로 보여줍니다.
  async findActiveCategories(): Promise<string[]> {
    const rows = await this.productRepository
      .createQueryBuilder('product')
      .select('DISTINCT product.category', 'category')
      .where('product.isActive = :isActive', { isActive: true })
      .orderBy('product.category', 'ASC')
      .getRawMany<{ category: string }>();
    return rows.map((row) => row.category);
  }

  async create(dto: CreateProductDto, actorEmail: string): Promise<Product> {
    const { linkFromProductId, ...createFields } = dto;
    // "동일 상품(예: 예전에 등록했던 같은 품목)"을 지정하면, 그 상품이 속한 그룹(이미
    // 그룹이 있다면 그 그룹, 없다면 그 상품 자신)에 합류시켜 매출 집계에서 함께 묶입니다.
    let groupId: string | null = null;
    if (linkFromProductId) {
      const linkedProduct = await this.findByIdOrFail(linkFromProductId);
      groupId = linkedProduct.groupId ?? linkedProduct.id;
    }

    const product = this.productRepository.create({ ...createFields, groupId });
    const saved = await this.productRepository.save(product);
    await this.auditLogService.record('product.create', actorEmail, saved.id, { ...dto });
    await this.recordInitialStock(saved.id, null, saved.stock, actorEmail);
    return saved;
  }

  // 재고는 이 메서드로 바꾸지 않습니다(UpdateProductDto에 stock이 없음). 아래 save()가
  // 예전에 읽어둔 stock 값으로 덮어쓰지 않도록, 재고 컬럼을 뺀 나머지만 update합니다.
  async update(id: string, dto: UpdateProductDto, actorEmail: string): Promise<Product> {
    const product = await this.findByIdOrFail(id);
    const priceBefore = Number(product.price);
    const costPriceBefore = Number(product.costPrice);
    if (Object.keys(dto).length > 0) {
      await this.productRepository.update(id, { ...dto });
    }
    await this.auditLogService.record('product.update', actorEmail, id, { ...dto });
    await this.recordPriceChange(id, priceBefore, costPriceBefore, dto, actorEmail);

    return this.findByIdOrFail(id);
  }

  // 주문 이력이 있는 상품은 FK 제약으로 하드 삭제가 불가능하므로 비활성화 처리합니다.
  async deactivate(id: string, actorEmail: string): Promise<void> {
    const product = await this.findByIdOrFail(id);
    product.isActive = false;
    await this.productRepository.save(product);
    await this.auditLogService.record('product.deactivate', actorEmail, id);
  }

  async findOptionsForProduct(productId: string): Promise<ProductOption[]> {
    await this.findByIdOrFail(productId);
    return this.productOptionRepository.find({
      where: { product: { id: productId } },
      order: { createdAt: 'ASC' },
    });
  }

  async createOption(
    productId: string,
    dto: CreateProductOptionDto,
    actorEmail: string,
  ): Promise<ProductOption> {
    const product = await this.findByIdOrFail(productId);
    const option = this.productOptionRepository.create({ ...dto, product });
    const saved = await this.productOptionRepository.save(option);
    await this.auditLogService.record('product_option.create', actorEmail, saved.id, {
      productId,
      ...dto,
    });
    await this.recordInitialStock(productId, saved.id, saved.stock, actorEmail);
    return saved;
  }

  async updateOption(
    productId: string,
    optionId: string,
    dto: UpdateProductOptionDto,
    actorEmail: string,
  ): Promise<ProductOption> {
    await this.findOptionByIdOrFail(productId, optionId);
    if (Object.keys(dto).length > 0) {
      await this.productOptionRepository.update(optionId, { ...dto });
    }
    await this.auditLogService.record('product_option.update', actorEmail, optionId, {
      productId,
      ...dto,
    });

    return this.findOptionByIdOrFail(productId, optionId);
  }

  // 주문 이력이 있는 옵션은 FK 제약으로 하드 삭제가 불가능하므로 비활성화 처리합니다.
  async deactivateOption(productId: string, optionId: string, actorEmail: string): Promise<void> {
    const option = await this.findOptionByIdOrFail(productId, optionId);
    option.isActive = false;
    await this.productOptionRepository.save(option);
    await this.auditLogService.record('product_option.deactivate', actorEmail, optionId, {
      productId,
    });
  }

  // 재고를 변동량만큼 더하거나 뺍니다. 주문 생성/취소와 같은 행을 같은 방식(비관적 잠금)
  // 으로 잡기 때문에, 조정하는 사이에 들어온 주문 차감분이 덮어써져 사라지지 않습니다.
  // 재고 값 변경과 이력 기록도 한 트랜잭션이라 둘 중 하나만 남는 일이 없습니다.
  async adjustStock(
    productId: string,
    productOptionId: string | null,
    dto: AdjustStockDto,
    actorEmail: string,
  ): Promise<{ stockBefore: number; stockAfter: number }> {
    const direction = ADJUSTMENT_REASON_DIRECTION[dto.reason];
    if (!direction) {
      throw new BadRequestException('재고 조정 사유를 선택해주세요.');
    }
    if (direction === 'increase' && dto.delta < 0) {
      throw new BadRequestException('입고/반품 입고는 수량을 늘리는 조정만 가능합니다.');
    }
    if (direction === 'decrease' && dto.delta > 0) {
      throw new BadRequestException('폐기/파손은 수량을 줄이는 조정만 가능합니다.');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const holder = productOptionId
        ? await manager
            .createQueryBuilder(ProductOption, 'option')
            .setLock('pessimistic_write')
            .where('option.id = :optionId AND option.product_id = :productId', {
              optionId: productOptionId,
              productId,
            })
            .getOne()
        : await manager
            .createQueryBuilder(Product, 'product')
            .setLock('pessimistic_write')
            .where('product.id = :productId', { productId })
            .getOne();
      if (!holder) {
        throw new NotFoundException(
          productOptionId ? '상품 옵션을 찾을 수 없습니다.' : '상품을 찾을 수 없습니다.',
        );
      }

      const stockBefore = holder.stock;
      const stockAfter = stockBefore + dto.delta;
      if (stockAfter < 0) {
        throw new BadRequestException(
          `현재 재고(${stockBefore}개)보다 많이 뺄 수 없습니다. 최신 재고를 확인해주세요.`,
        );
      }

      if (productOptionId) {
        await manager.update(ProductOption, productOptionId, { stock: stockAfter });
      } else {
        await manager.update(Product, productId, { stock: stockAfter });
      }
      await this.stockMovementService.record(
        {
          productId,
          productOptionId,
          reason: dto.reason,
          quantityChange: dto.delta,
          stockAfter,
          actorEmail,
          memo: dto.memo ?? null,
        },
        manager,
      );
      return { stockBefore, stockAfter };
    });

    await this.auditLogService.record(
      'product.stock_adjust',
      actorEmail,
      productOptionId ?? productId,
      {
        productId,
        productOptionId,
        reason: dto.reason,
        delta: dto.delta,
        memo: dto.memo ?? null,
        stockBefore: result.stockBefore,
        stockAfter: result.stockAfter,
      },
    );

    // 품절(0)이었다가 다시 구매 가능(1 이상)해진 경우에만 재입고 알림을 신청자에게 보냅니다.
    if (result.stockBefore === 0 && result.stockAfter > 0) {
      void this.restockSubscriptionService
        .notifySubscribers(productId, productOptionId)
        .catch((error) => Sentry.captureException(error));
    }
    return result;
  }

  // 등록 시점의 재고도 이력에 남겨야 "이력을 다 더하면 현재 재고"가 성립합니다.
  private async recordInitialStock(
    productId: string,
    productOptionId: string | null,
    stock: number,
    actorEmail: string,
  ): Promise<void> {
    if (stock <= 0) {
      return;
    }
    await this.stockMovementService.record({
      productId,
      productOptionId,
      reason: StockMovementReason.RESTOCK,
      quantityChange: stock,
      stockAfter: stock,
      actorEmail,
      memo: '등록 시 초기 재고',
    });
  }

  // 가격/원가 중 하나라도 실제로 바뀐 경우에만 이력을 남깁니다(dto에 값이 왔지만
  // 기존과 동일한 경우까지 기록하면 "아무것도 안 바뀐 변경"이 계속 쌓입니다).
  private async recordPriceChange(
    productId: string,
    priceBefore: number,
    costPriceBefore: number,
    dto: UpdateProductDto,
    actorEmail: string,
  ): Promise<void> {
    const newPrice = dto.price ?? priceBefore;
    const newCostPrice = dto.costPrice ?? costPriceBefore;
    if (newPrice === priceBefore && newCostPrice === costPriceBefore) {
      return;
    }
    await this.productPriceHistoryService.record({
      productId,
      oldPrice: priceBefore,
      newPrice,
      oldCostPrice: costPriceBefore,
      newCostPrice,
      actorEmail,
    });
  }

  private async findOptionByIdOrFail(productId: string, optionId: string): Promise<ProductOption> {
    const option = await this.productOptionRepository.findOne({
      where: { id: optionId, product: { id: productId } },
    });
    if (!option) {
      throw new NotFoundException('상품 옵션을 찾을 수 없습니다.');
    }
    return option;
  }
}
