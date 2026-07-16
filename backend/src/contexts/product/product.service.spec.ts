import { Repository } from 'typeorm';
import { ProductService } from './product.service';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { ProductQueryDto } from './dto/product-query.dto';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('ProductService.findAllActive', () => {
  let productRepository: jest.Mocked<
    Pick<Repository<Product>, 'findAndCount' | 'findOne' | 'find' | 'create' | 'save'>
  >;
  let productOptionRepository: jest.Mocked<
    Pick<Repository<ProductOption>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: ProductService;

  const buildQuery = (overrides: Partial<ProductQueryDto> = {}): ProductQueryDto =>
    Object.assign(new ProductQueryDto(), { page: 1, limit: 20, ...overrides });

  beforeEach(() => {
    productRepository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    productOptionRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'option-1', ...value })),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    service = new ProductService(
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      auditLogService as unknown as AuditLogService,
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

  it('검색어를 지정하면 상품명 또는 설명에서 매칭되도록 OR 조건으로 조회한다', async () => {
    await service.findAllActive(buildQuery({ search: '사과' }));

    const call = productRepository.findAndCount.mock.calls[0][0] as { where: unknown[] };
    expect(Array.isArray(call.where)).toBe(true);
    expect(call.where).toHaveLength(2);
  });

  it('총 개수(total)와 항목(items)을 그대로 반환한다', async () => {
    const products = [{ id: 'p1' }, { id: 'p2' }] as Product[];
    productRepository.findAndCount.mockResolvedValue([products, 2]);

    const result = await service.findAllActive(buildQuery());

    expect(result.items).toBe(products);
    expect(result.total).toBe(2);
  });
});

describe('ProductService - 상품 옵션', () => {
  let productRepository: jest.Mocked<Pick<Repository<Product>, 'findOne' | 'save'>>;
  let productOptionRepository: jest.Mocked<
    Pick<Repository<ProductOption>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: ProductService;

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
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    service = new ProductService(
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      auditLogService as unknown as AuditLogService,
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
