import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsOrder, FindOptionsWhere, Like, Repository } from 'typeorm';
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
import { StockMovementReason } from './domain/stock-movement.entity';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ProductSalesStat } from './domain/product-sales-stat.entity';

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

  // "인기순"은 결제 확인(CONFIRMED)된 주문의 실제 판매 수량 합계 기준입니다. 예전엔 상품마다
  // 상관 서브쿼리로 order_items를 집계했는데, 주문이 쌓일수록 느려져서(상품 5천·주문항목 25만
  // 건 기준 약 920ms) 미리 집계해 둔 product_sales_stats를 PK로 LEFT JOIN합니다(약 4ms).
  // 상품당 집계 행이 최대 1개라 JOIN해도 행이 늘지 않아 페이지네이션 카운트가 왜곡되지 않습니다.
  // skip/take 대신 offset/limit을 쓰는 이유: JOIN이 있으면 TypeORM이 skip/take를 DISTINCT
  // 서브쿼리 방식으로 바꾸는데, 그 방식은 COALESCE 같은 표현식 정렬을 처리하지 못합니다.
  // 조인 대상을 select하지 않으므로 LIMIT을 그대로 걸어도 결과가 잘리지 않습니다.
  private async findAllActiveByPopularity(query: ProductQueryDto): Promise<PaginatedProducts> {
    const qb = this.productRepository
      .createQueryBuilder('product')
      .leftJoin(ProductSalesStat, 'sales', 'sales.productId = product.id')
      .where('product.isActive = :isActive', { isActive: true })
      .orderBy('COALESCE(sales.soldQuantity, 0)', 'DESC')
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
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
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
    return saved;
  }

  async update(id: string, dto: UpdateProductDto, actorEmail: string): Promise<Product> {
    const product = await this.findByIdOrFail(id);
    const stockBefore = product.stock;
    Object.assign(product, dto);
    const saved = await this.productRepository.save(product);
    await this.auditLogService.record('product.update', actorEmail, id, { ...dto });

    await this.recordManualStockAdjustment(id, null, stockBefore, dto.stock, actorEmail);

    return saved;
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
    return saved;
  }

  async updateOption(
    productId: string,
    optionId: string,
    dto: UpdateProductOptionDto,
    actorEmail: string,
  ): Promise<ProductOption> {
    const option = await this.findOptionByIdOrFail(productId, optionId);
    const stockBefore = option.stock;
    Object.assign(option, dto);
    const saved = await this.productOptionRepository.save(option);
    await this.auditLogService.record('product_option.update', actorEmail, optionId, {
      productId,
      ...dto,
    });

    await this.recordManualStockAdjustment(productId, optionId, stockBefore, dto.stock, actorEmail);

    return saved;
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

  // 상품/옵션 수정 모두 "재고 값이 실제로 바뀐 경우에만" 관리자 조정 이력을 남기는
  // 동일한 규칙을 따르므로 한 곳에 모아둡니다.
  private async recordManualStockAdjustment(
    productId: string,
    productOptionId: string | null,
    stockBefore: number,
    newStock: number | undefined,
    actorEmail: string,
  ): Promise<void> {
    if (newStock === undefined || newStock === stockBefore) {
      return;
    }
    await this.stockMovementService.record({
      productId,
      productOptionId,
      reason: StockMovementReason.ADMIN_ADJUSTMENT,
      quantityChange: newStock - stockBefore,
      stockAfter: newStock,
      actorEmail,
    });

    // 품절(0)이었다가 다시 구매 가능(1 이상)해진 경우에만 재입고 알림을 신청자에게 보냅니다.
    if (stockBefore === 0 && newStock > 0) {
      await this.restockSubscriptionService.notifySubscribers(productId, productOptionId);
    }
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
