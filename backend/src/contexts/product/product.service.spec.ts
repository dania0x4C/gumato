import { DataSource, Repository } from 'typeorm';
import { StockMovementReason } from './domain/stock-movement.entity';
import { ProductService } from './product.service';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { ProductQueryDto } from './dto/product-query.dto';
import { ProductSortOption } from './dto/product-sort-option.enum';
import { AuditLogService } from '../audit-log/audit-log.service';
import { StockMovementService } from './stock-movement.service';
import { RestockSubscriptionService } from './restock-subscription.service';
import { ProductPriceHistoryService } from './product-price-history.service';

const buildStockMovementService = (): jest.Mocked<Pick<StockMovementService, 'record'>> => ({
  record: jest.fn().mockResolvedValue(undefined),
});

const buildProductPriceHistoryService = (): jest.Mocked<
  Pick<ProductPriceHistoryService, 'record'>
> => ({
  record: jest.fn().mockResolvedValue(undefined),
});

const buildRestockSubscriptionService = (): jest.Mocked<
  Pick<RestockSubscriptionService, 'notifySubscribers'>
> => ({
  notifySubscribers: jest.fn().mockResolvedValue(undefined),
});

type ProductQueryBuilderMock = {
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  setParameter: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  getManyAndCount: jest.Mock;
};

const buildQueryBuilderMock = (result: [Product[], number] = [[], 0]): ProductQueryBuilderMock => {
  const qb = {} as ProductQueryBuilderMock;
  qb.where = jest.fn().mockReturnValue(qb);
  qb.andWhere = jest.fn().mockReturnValue(qb);
  qb.orderBy = jest.fn().mockReturnValue(qb);
  qb.addOrderBy = jest.fn().mockReturnValue(qb);
  qb.setParameter = jest.fn().mockReturnValue(qb);
  qb.skip = jest.fn().mockReturnValue(qb);
  qb.take = jest.fn().mockReturnValue(qb);
  qb.getManyAndCount = jest.fn().mockResolvedValue(result);
  return qb;
};

// adjustStock()의 트랜잭션/행 잠금 조회를 흉내 냅니다. holder에 잠금 조회 결과를 넣습니다.
const buildDataSource = () => {
  const state: { holder: unknown } = { holder: null };
  const manager = {
    createQueryBuilder: jest.fn().mockImplementation(() => ({
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockImplementation(() => Promise.resolve(state.holder)),
    })),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  return {
    manager,
    transaction: jest.fn().mockImplementation((cb) => cb(manager)),
    get holder() {
      return state.holder;
    },
    set holder(value: unknown) {
      state.holder = value;
    },
  };
};

describe('ProductService.findAllActive', () => {
  let productRepository: jest.Mocked<
    Pick<
      Repository<Product>,
      'findAndCount' | 'findOne' | 'find' | 'create' | 'save' | 'createQueryBuilder'
    >
  >;
  let productOptionRepository: jest.Mocked<
    Pick<Repository<ProductOption>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let stockMovementService: jest.Mocked<Pick<StockMovementService, 'record'>>;
  let restockSubscriptionService: jest.Mocked<
    Pick<RestockSubscriptionService, 'notifySubscribers'>
  >;
  let productPriceHistoryService: jest.Mocked<Pick<ProductPriceHistoryService, 'record'>>;
  let service: ProductService;
  let dataSource: ReturnType<typeof buildDataSource>;

  const buildQuery = (overrides: Partial<ProductQueryDto> = {}): ProductQueryDto =>
    Object.assign(new ProductQueryDto(), { page: 1, limit: 20, ...overrides });

  beforeEach(() => {
    productRepository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
      createQueryBuilder: jest
        .fn()
        .mockImplementation(
          () =>
            buildQueryBuilderMock() as unknown as ReturnType<
              Repository<Product>['createQueryBuilder']
            >,
        ),
    };
    productOptionRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'option-1', ...value })),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    stockMovementService = buildStockMovementService();
    restockSubscriptionService = buildRestockSubscriptionService();
    productPriceHistoryService = buildProductPriceHistoryService();
    dataSource = buildDataSource();
    service = new ProductService(
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      auditLogService as unknown as AuditLogService,
      stockMovementService as unknown as StockMovementService,
      restockSubscriptionService as unknown as RestockSubscriptionService,
      productPriceHistoryService as unknown as ProductPriceHistoryService,
      dataSource as unknown as DataSource,
    );
  });

  it('기본 조회는 판매중(isActive) 상품만, 페이지/개수만큼 skip·take 한다', async () => {
    await service.findAllActive(buildQuery({ page: 2, limit: 10 }));

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true },
        skip: 10,
        take: 10,
      }),
    );
  });

  it('카테고리를 지정하면 where 조건에 포함된다', async () => {
    await service.findAllActive(buildQuery({ category: '과일' }));

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, category: '과일' },
      }),
    );
  });

  it('검색어를 지정하면 findAndCount 대신 FULLTEXT 관련도(MATCH AGAINST) 쿼리로 조회한다', async () => {
    const queryBuilder = buildQueryBuilderMock();
    productRepository.createQueryBuilder.mockReturnValue(
      queryBuilder as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    await service.findAllActive(buildQuery({ search: '사과', page: 2, limit: 10 }));

    expect(productRepository.findAndCount).not.toHaveBeenCalled();
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('MATCH(product.name, product.description) AGAINST'),
      { search: '사과' },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      expect.stringContaining('MATCH(product.name, product.description) AGAINST'),
      'DESC',
    );
    expect(queryBuilder.skip).toHaveBeenCalledWith(10);
    expect(queryBuilder.take).toHaveBeenCalledWith(10);
  });

  it('검색어와 카테고리를 함께 지정하면 카테고리 조건도 andWhere로 함께 걸린다', async () => {
    const queryBuilder = buildQueryBuilderMock();
    productRepository.createQueryBuilder.mockReturnValue(
      queryBuilder as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    await service.findAllActive(buildQuery({ search: '사과', category: '과일' }));

    expect(queryBuilder.andWhere).toHaveBeenCalledWith('product.category = :category', {
      category: '과일',
    });
  });

  it('검색어 조회 결과의 total/items도 그대로 반환한다', async () => {
    const products = [{ id: 'p1' }, { id: 'p2' }] as Product[];
    productRepository.createQueryBuilder.mockReturnValue(
      buildQueryBuilderMock([products, 2]) as unknown as ReturnType<
        Repository<Product>['createQueryBuilder']
      >,
    );

    const result = await service.findAllActive(buildQuery({ search: '사과' }));

    expect(result.items).toBe(products);
    expect(result.total).toBe(2);
  });

  it('총 개수(total)와 항목(items)을 그대로 반환한다', async () => {
    const products = [{ id: 'p1' }, { id: 'p2' }] as Product[];
    productRepository.findAndCount.mockResolvedValue([products, 2]);

    const result = await service.findAllActive(buildQuery());

    expect(result.items).toBe(products);
    expect(result.total).toBe(2);
  });

  it('가격 낮은순을 지정하면 price ASC로 정렬한다', async () => {
    await service.findAllActive(buildQuery({ sort: ProductSortOption.PRICE_ASC }));

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ order: { price: 'ASC' } }),
    );
  });

  it('가격 높은순을 지정하면 price DESC로 정렬한다', async () => {
    await service.findAllActive(buildQuery({ sort: ProductSortOption.PRICE_DESC }));

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ order: { price: 'DESC' } }),
    );
  });

  it('정렬을 지정하지 않으면 최신순(createdAt DESC)으로 정렬한다', async () => {
    await service.findAllActive(buildQuery());

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ order: { createdAt: 'DESC' } }),
    );
  });

  it('검색 중에도 가격 정렬을 지정하면 관련도 대신 가격순으로 정렬한다', async () => {
    const queryBuilder = buildQueryBuilderMock();
    productRepository.createQueryBuilder.mockReturnValue(
      queryBuilder as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    await service.findAllActive(buildQuery({ search: '사과', sort: ProductSortOption.PRICE_ASC }));

    expect(queryBuilder.orderBy).toHaveBeenCalledWith('product.price', 'ASC');
  });

  it('인기순을 지정하면 판매 수량 서브쿼리로 정렬하는 쿼리빌더를 사용한다', async () => {
    const products = [{ id: 'p1' }, { id: 'p2' }] as Product[];
    const queryBuilder = buildQueryBuilderMock([products, 2]);
    productRepository.createQueryBuilder.mockReturnValue(
      queryBuilder as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    const result = await service.findAllActive(
      buildQuery({ sort: ProductSortOption.POPULARITY, page: 2, limit: 10 }),
    );

    expect(productRepository.findAndCount).not.toHaveBeenCalled();
    expect(queryBuilder.where).toHaveBeenCalledWith('product.isActive = :isActive', {
      isActive: true,
    });
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      expect.stringContaining('SUM(item.quantity)'),
      'DESC',
    );
    // 부분 환불된 주문의 판매분도 인기순에 포함합니다(남은 상품은 실제로 팔린 것).
    expect(queryBuilder.setParameter).toHaveBeenCalledWith('paymentStatuses', [
      'CONFIRMED',
      'PARTIALLY_REFUNDED',
    ]);
    expect(queryBuilder.skip).toHaveBeenCalledWith(10);
    expect(queryBuilder.take).toHaveBeenCalledWith(10);
    expect(result.items).toBe(products);
    expect(result.total).toBe(2);
  });

  it('인기순 + 카테고리/검색어를 함께 지정하면 두 조건 모두 andWhere로 걸린다', async () => {
    const queryBuilder = buildQueryBuilderMock();
    productRepository.createQueryBuilder.mockReturnValue(
      queryBuilder as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    await service.findAllActive(
      buildQuery({ sort: ProductSortOption.POPULARITY, category: '과일', search: '사과' }),
    );

    expect(queryBuilder.andWhere).toHaveBeenCalledWith('product.category = :category', {
      category: '과일',
    });
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('MATCH(product.name, product.description) AGAINST'),
      { search: '사과' },
    );
  });

  it('findActiveCategories는 판매중인 상품의 중복 없는 카테고리 목록을 반환한다', async () => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([{ category: '과일' }, { category: '채소' }]),
    };
    productRepository.createQueryBuilder.mockReturnValue(
      qb as unknown as ReturnType<Repository<Product>['createQueryBuilder']>,
    );

    const result = await service.findActiveCategories();

    expect(qb.where).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: true });
    expect(result).toEqual(['과일', '채소']);
  });
});

describe('ProductService - 관리자 검색 및 동일 상품 연결', () => {
  let productRepository: jest.Mocked<
    Pick<Repository<Product>, 'findOne' | 'find' | 'findAndCount' | 'create' | 'save' | 'update'>
  >;
  let productOptionRepository: jest.Mocked<
    Pick<Repository<ProductOption>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let stockMovementService: jest.Mocked<Pick<StockMovementService, 'record'>>;
  let restockSubscriptionService: jest.Mocked<
    Pick<RestockSubscriptionService, 'notifySubscribers'>
  >;
  let productPriceHistoryService: jest.Mocked<Pick<ProductPriceHistoryService, 'record'>>;
  let service: ProductService;
  let dataSource: ReturnType<typeof buildDataSource>;

  beforeEach(() => {
    productRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      create: jest.fn().mockImplementation((value) => value),
      save: jest
        .fn()
        .mockImplementation((value) => Promise.resolve({ id: 'new-product', ...value })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    productOptionRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn(),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    stockMovementService = buildStockMovementService();
    restockSubscriptionService = buildRestockSubscriptionService();
    productPriceHistoryService = buildProductPriceHistoryService();
    dataSource = buildDataSource();
    service = new ProductService(
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      auditLogService as unknown as AuditLogService,
      stockMovementService as unknown as StockMovementService,
      restockSubscriptionService as unknown as RestockSubscriptionService,
      productPriceHistoryService as unknown as ProductPriceHistoryService,
      dataSource as unknown as DataSource,
    );
  });

  it('검색어를 지정하면 상품명 LIKE 조건으로 조회한다', async () => {
    await service.findAllForAdmin({ search: '양파', page: 1, limit: 50 });

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: expect.anything() } }),
    );
  });

  it('페이지/개수에 맞춰 skip·take를 계산한다', async () => {
    await service.findAllForAdmin({ page: 3, limit: 10 });

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });

  it('검색어가 없으면 전체 상품을 조회한다(비활성화된 상품 포함)', async () => {
    await service.findAllForAdmin();

    expect(productRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined }),
    );
  });

  it('linkFromProductId 없이 등록하면 groupId가 null이다', async () => {
    await service.create(
      {
        name: '당근',
        description: '설명',
        category: '채소',
        origin: '국산',
        price: 1000,
        costPrice: 500,
        stock: 10,
      },
      'admin@example.com',
    );

    expect(productRepository.save).toHaveBeenCalledWith(expect.objectContaining({ groupId: null }));
  });

  it('아직 그룹이 없는 상품을 연결하면 그 상품 자신의 id를 groupId로 쓴다', async () => {
    productRepository.findOne.mockResolvedValue({ id: 'old-onion', groupId: null } as Product);

    await service.create(
      {
        name: '햇양파',
        description: '설명',
        category: '채소',
        origin: '국산',
        price: 2000,
        costPrice: 1000,
        stock: 5,
        linkFromProductId: 'old-onion',
      },
      'admin@example.com',
    );

    expect(productRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'old-onion' }),
    );
  });

  it('이미 그룹이 있는 상품을 연결하면 그 그룹에 합류한다', async () => {
    productRepository.findOne.mockResolvedValue({
      id: 'mid-onion',
      groupId: 'first-onion',
    } as Product);

    await service.create(
      {
        name: '가을양파',
        description: '설명',
        category: '채소',
        origin: '국산',
        price: 2000,
        costPrice: 1000,
        stock: 5,
        linkFromProductId: 'mid-onion',
      },
      'admin@example.com',
    );

    expect(productRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'first-onion' }),
    );
  });

  it('상품 수정은 재고 컬럼을 덮어쓰지 않는다(읽어둔 재고로 동시 주문 차감분을 지우지 않도록)', async () => {
    productRepository.findOne.mockResolvedValue({ id: 'product-1', stock: 10 } as Product);

    await service.update('product-1', { description: '새 설명' }, 'admin@example.com');

    expect(productRepository.update).toHaveBeenCalledWith('product-1', { description: '새 설명' });
    expect(productRepository.save).not.toHaveBeenCalled();
    expect(stockMovementService.record).not.toHaveBeenCalled();
  });

  it('가격을 바꿔 상품을 수정하면 가격 변동 이력을 남긴다', async () => {
    productRepository.findOne.mockResolvedValue({
      id: 'product-1',
      stock: 10,
      price: 1000,
      costPrice: 500,
    } as Product);

    await service.update('product-1', { price: 1200 }, 'admin@example.com');

    expect(productPriceHistoryService.record).toHaveBeenCalledWith({
      productId: 'product-1',
      oldPrice: 1000,
      newPrice: 1200,
      oldCostPrice: 500,
      newCostPrice: 500,
      actorEmail: 'admin@example.com',
    });
  });

  it('원가만 바꿔도 가격 변동 이력을 남긴다', async () => {
    productRepository.findOne.mockResolvedValue({
      id: 'product-1',
      stock: 10,
      price: 1000,
      costPrice: 500,
    } as Product);

    await service.update('product-1', { costPrice: 700 }, 'admin@example.com');

    expect(productPriceHistoryService.record).toHaveBeenCalledWith({
      productId: 'product-1',
      oldPrice: 1000,
      newPrice: 1000,
      oldCostPrice: 500,
      newCostPrice: 700,
      actorEmail: 'admin@example.com',
    });
  });

  it('가격/원가와 무관한 필드만 바뀌면 가격 이력을 남기지 않는다', async () => {
    productRepository.findOne.mockResolvedValue({
      id: 'product-1',
      stock: 10,
      price: 1000,
      costPrice: 500,
    } as Product);

    await service.update('product-1', { description: '새 설명' }, 'admin@example.com');

    expect(productPriceHistoryService.record).not.toHaveBeenCalled();
  });

  it('같은 값으로 "변경"해도 실제로 바뀐 게 없으면 이력을 남기지 않는다', async () => {
    productRepository.findOne.mockResolvedValue({
      id: 'product-1',
      stock: 10,
      price: 1000,
      costPrice: 500,
    } as Product);

    await service.update('product-1', { price: 1000 }, 'admin@example.com');

    expect(productPriceHistoryService.record).not.toHaveBeenCalled();
  });

  describe('adjustStock', () => {
    it('잠금 조회한 최신 재고에 변동량을 더하고 같은 트랜잭션에서 이력(사유·메모)을 남긴다', async () => {
      dataSource.holder = { id: 'product-1', stock: 10 };

      const result = await service.adjustStock(
        'product-1',
        null,
        { delta: 5, reason: StockMovementReason.RESTOCK, memo: '거래처 입고' },
        'admin@example.com',
      );

      expect(result).toEqual({ stockBefore: 10, stockAfter: 15 });
      expect(dataSource.manager.update).toHaveBeenCalledWith(Product, 'product-1', { stock: 15 });
      expect(stockMovementService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'product-1',
          reason: StockMovementReason.RESTOCK,
          quantityChange: 5,
          stockAfter: 15,
          memo: '거래처 입고',
          actorEmail: 'admin@example.com',
        }),
        dataSource.manager,
      );
    });

    it('현재 재고보다 많이 빼면 거부한다', async () => {
      dataSource.holder = { id: 'product-1', stock: 2 };

      await expect(
        service.adjustStock(
          'product-1',
          null,
          { delta: -3, reason: StockMovementReason.DISPOSAL },
          'admin@example.com',
        ),
      ).rejects.toThrow('현재 재고(2개)보다 많이 뺄 수 없습니다');
      expect(dataSource.manager.update).not.toHaveBeenCalled();
    });

    it.each([
      [StockMovementReason.RESTOCK, -1],
      [StockMovementReason.RETURN, -1],
      [StockMovementReason.DISPOSAL, 1],
      [StockMovementReason.DAMAGE, 1],
    ])('사유(%s)와 방향이 맞지 않는 변동량(%d)은 거부한다', async (reason, delta) => {
      dataSource.holder = { id: 'product-1', stock: 10 };

      await expect(
        service.adjustStock('product-1', null, { delta, reason }, 'admin@example.com'),
      ).rejects.toThrow();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('품절(0)이었다가 재고가 생기면 재입고 알림을 보낸다', async () => {
      dataSource.holder = { id: 'product-1', stock: 0 };

      await service.adjustStock(
        'product-1',
        null,
        { delta: 10, reason: StockMovementReason.RESTOCK },
        'admin@example.com',
      );

      expect(restockSubscriptionService.notifySubscribers).toHaveBeenCalledWith('product-1', null);
    });

    it('재고가 이미 있던 상품의 재고를 늘려도 재입고 알림을 보내지 않는다', async () => {
      dataSource.holder = { id: 'product-1', stock: 5 };

      await service.adjustStock(
        'product-1',
        null,
        { delta: 5, reason: StockMovementReason.STOCKTAKE },
        'admin@example.com',
      );

      expect(restockSubscriptionService.notifySubscribers).not.toHaveBeenCalled();
    });

    it('옵션 재고 조정은 옵션 행을 갱신한다', async () => {
      dataSource.holder = { id: 'option-1', stock: 4 };

      await service.adjustStock(
        'product-1',
        'option-1',
        { delta: -1, reason: StockMovementReason.DAMAGE },
        'admin@example.com',
      );

      expect(dataSource.manager.update).toHaveBeenCalledWith(ProductOption, 'option-1', {
        stock: 3,
      });
    });
  });
});

describe('ProductService - 상품 옵션', () => {
  let productRepository: jest.Mocked<Pick<Repository<Product>, 'findOne' | 'save'>>;
  let productOptionRepository: jest.Mocked<
    Pick<Repository<ProductOption>, 'findOne' | 'find' | 'create' | 'save' | 'update'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let stockMovementService: jest.Mocked<Pick<StockMovementService, 'record'>>;
  let restockSubscriptionService: jest.Mocked<
    Pick<RestockSubscriptionService, 'notifySubscribers'>
  >;
  let productPriceHistoryService: jest.Mocked<Pick<ProductPriceHistoryService, 'record'>>;
  let service: ProductService;
  let dataSource: ReturnType<typeof buildDataSource>;

  beforeEach(() => {
    productRepository = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    productOptionRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'option-1', ...value })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    stockMovementService = buildStockMovementService();
    restockSubscriptionService = buildRestockSubscriptionService();
    productPriceHistoryService = buildProductPriceHistoryService();
    dataSource = buildDataSource();
    service = new ProductService(
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      auditLogService as unknown as AuditLogService,
      stockMovementService as unknown as StockMovementService,
      restockSubscriptionService as unknown as RestockSubscriptionService,
      productPriceHistoryService as unknown as ProductPriceHistoryService,
      dataSource as unknown as DataSource,
    );
  });

  it('존재하지 않는 상품에 옵션을 추가하려 하면 예외를 던진다', async () => {
    productRepository.findOne.mockResolvedValue(null);

    await expect(
      service.createOption(
        'missing-product',
        { name: '1kg', price: 5000, stock: 10 },
        'admin@example.com',
      ),
    ).rejects.toThrow('상품을 찾을 수 없습니다.');
    expect(productOptionRepository.save).not.toHaveBeenCalled();
  });

  it('상품이 존재하면 옵션을 생성하고 상품과 연결한다', async () => {
    const product = { id: 'product-1', name: '사과' } as Product;
    productRepository.findOne.mockResolvedValue(product);

    await service.createOption(
      'product-1',
      { name: '1kg', price: 5000, stock: 10 },
      'admin@example.com',
    );

    expect(productOptionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: '1kg', price: 5000, stock: 10, product }),
    );
    expect(auditLogService.record).toHaveBeenCalledWith(
      'product_option.create',
      'admin@example.com',
      expect.any(String),
      expect.objectContaining({ productId: 'product-1' }),
    );
  });

  it('다른 상품 소속 옵션 id를 수정하려 하면 예외를 던진다 (product 조건 불일치)', async () => {
    productOptionRepository.findOne.mockResolvedValue(null);

    await expect(
      service.updateOption(
        'product-1',
        'option-from-other-product',
        { price: 6000 },
        'admin@example.com',
      ),
    ).rejects.toThrow('상품 옵션을 찾을 수 없습니다.');
  });

  it('옵션을 비활성화하면 isActive가 false로 저장된다', async () => {
    const option = { id: 'option-1', isActive: true } as ProductOption;
    productOptionRepository.findOne.mockResolvedValue(option);

    await service.deactivateOption('product-1', 'option-1', 'admin@example.com');

    expect(productOptionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: false }),
    );
    expect(auditLogService.record).toHaveBeenCalledWith(
      'product_option.deactivate',
      'admin@example.com',
      'option-1',
      expect.objectContaining({ productId: 'product-1' }),
    );
  });
});
