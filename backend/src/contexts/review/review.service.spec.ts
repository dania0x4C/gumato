import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ReviewService } from './review.service';
import { Review } from './domain/review.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('ReviewService', () => {
  const dto = { productId: 'product-1', rating: 5, content: '아주 좋아요' };

  let reviewRepository: jest.Mocked<
    Pick<
      Repository<Review>,
      'find' | 'findOne' | 'create' | 'save' | 'delete' | 'findAndCount' | 'createQueryBuilder'
    >
  >;
  let orderItemRepository: jest.Mocked<Pick<Repository<OrderItem>, 'createQueryBuilder'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let queryBuilderMock: {
    innerJoin: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    getExists: jest.Mock;
  };
  let ratingQueryBuilderMock: {
    select: jest.Mock;
    addSelect: jest.Mock;
    where: jest.Mock;
    groupBy: jest.Mock;
    getRawMany: jest.Mock;
  };
  let service: ReviewService;

  beforeEach(() => {
    queryBuilderMock = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn(),
    };
    ratingQueryBuilderMock = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    };
    reviewRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'review-1', ...value })),
      delete: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      createQueryBuilder: jest.fn().mockReturnValue(ratingQueryBuilderMock),
    };
    orderItemRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new ReviewService(
      reviewRepository as unknown as Repository<Review>,
      orderItemRepository as unknown as Repository<OrderItem>,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('create', () => {
    it('결제 완료된 구매 이력이 없으면 리뷰 작성을 거부한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(false);

      await expect(service.create('user-1', dto)).rejects.toThrow(BadRequestException);
      expect(reviewRepository.save).not.toHaveBeenCalled();
    });

    it('이미 리뷰를 작성했고 그 이후 새로 결제 확인된 주문이 없으면 재작성을 거부한다', async () => {
      queryBuilderMock.getExists
        .mockResolvedValueOnce(true) // 최초 결제 완료 구매 이력 확인
        .mockResolvedValueOnce(false); // 마지막 리뷰 작성 이후 새 결제 완료 구매는 없음
      reviewRepository.findOne.mockResolvedValue({
        id: 'review-1',
        updatedAt: new Date('2026-01-01'),
      } as Review);

      await expect(service.create('user-1', dto)).rejects.toThrow(ConflictException);
      expect(reviewRepository.save).not.toHaveBeenCalled();
    });

    it('이미 리뷰를 작성했더라도 그 이후 재구매해 결제가 확인되면 기존 리뷰를 덮어쓴다', async () => {
      queryBuilderMock.getExists
        .mockResolvedValueOnce(true) // 최초 결제 완료 구매 이력 확인
        .mockResolvedValueOnce(true); // 마지막 리뷰 작성 이후 새 결제 완료 구매 있음
      reviewRepository.findOne
        .mockResolvedValueOnce({
          id: 'review-1',
          rating: 3,
          content: '예전 리뷰',
          updatedAt: new Date('2026-01-01'),
        } as Review)
        .mockResolvedValueOnce({
          id: 'review-1',
          rating: 5,
          content: '아주 좋아요',
          user: { id: 'user-1', name: '홍길동' },
        } as Review);

      const result = await service.create('user-1', dto);

      expect(reviewRepository.create).not.toHaveBeenCalled();
      expect(reviewRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'review-1', rating: 5, content: '아주 좋아요' }),
      );
      expect(result.id).toBe('review-1');
    });

    it('결제 완료 구매 이력이 있고 첫 리뷰면 정상 생성된다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(true);
      reviewRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'review-1',
        rating: 5,
        content: '아주 좋아요',
        user: { id: 'user-1', name: '홍길동' },
      } as Review);

      await service.create('user-1', dto);

      expect(reviewRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 5, content: '아주 좋아요' }),
      );
    });

    it('사진 URL을 함께 보내면 그대로 저장한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(true);
      reviewRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'review-1',
        user: { id: 'user-1', name: '홍길동' },
      } as Review);

      await service.create('user-1', { ...dto, imageUrls: ['https://cdn.example.com/a.jpg'] });

      expect(reviewRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ imageUrls: ['https://cdn.example.com/a.jpg'] }),
      );
    });

    it('사진 URL이 없으면 null로 저장한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(true);
      reviewRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'review-1',
        user: { id: 'user-1', name: '홍길동' },
      } as Review);

      await service.create('user-1', dto);

      expect(reviewRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ imageUrls: null }),
      );
    });

    it('save() 결과에는 eager 관계가 채워지지 않으므로 저장 후 다시 조회해서 반환한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(true);
      reviewRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'review-1',
        rating: 5,
        content: '아주 좋아요',
        user: { id: 'user-1', name: '홍길동' },
      } as Review);

      const result = await service.create('user-1', dto);

      expect(result.user.name).toBe('홍길동');
      expect(reviewRepository.findOne).toHaveBeenLastCalledWith({ where: { id: 'review-1' } });
    });
  });

  describe('remove', () => {
    it('본인이 작성한 리뷰가 아니면 삭제를 거부한다', async () => {
      reviewRepository.findOne.mockResolvedValue({
        id: 'review-1',
        user: { id: 'other-user' },
      } as Review);

      await expect(service.remove('user-1', 'review-1')).rejects.toThrow(ForbiddenException);
      expect(reviewRepository.delete).not.toHaveBeenCalled();
    });

    it('본인이 작성한 리뷰는 삭제할 수 있다', async () => {
      reviewRepository.findOne.mockResolvedValue({
        id: 'review-1',
        user: { id: 'user-1' },
      } as Review);

      await service.remove('user-1', 'review-1');

      expect(reviewRepository.delete).toHaveBeenCalledWith('review-1');
    });
  });

  describe('removeAsAdmin', () => {
    it('관리자가 리뷰를 강제 삭제하면 감사로그를 남긴다', async () => {
      reviewRepository.findOne.mockResolvedValue({ id: 'review-1' } as Review);

      await service.removeAsAdmin('review-1', 'admin@example.com');

      expect(reviewRepository.delete).toHaveBeenCalledWith('review-1');
      expect(auditLogService.record).toHaveBeenCalledWith(
        'review.delete',
        'admin@example.com',
        'review-1',
      );
    });
  });

  describe('findAllForAdmin', () => {
    it('최신순으로 페이지네이션해서 조회한다', async () => {
      const reviews = [{ id: 'review-1' }, { id: 'review-2' }] as Review[];
      reviewRepository.findAndCount.mockResolvedValue([reviews, 2]);

      const result = await service.findAllForAdmin({ page: 2, limit: 10 });

      expect(reviewRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          order: { createdAt: 'DESC' },
          skip: 10,
          take: 10,
        }),
      );
      expect(result.items).toBe(reviews);
      expect(result.total).toBe(2);
    });
  });

  describe('getRatingSummaries', () => {
    it('상품 ID가 없으면 쿼리 없이 빈 맵을 반환한다', async () => {
      const result = await service.getRatingSummaries([]);

      expect(result.size).toBe(0);
      expect(reviewRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('상품별 평균 별점을 소수 첫째자리로 반올림하고 리뷰 수를 숫자로 변환해서 맵으로 반환한다', async () => {
      ratingQueryBuilderMock.getRawMany.mockResolvedValue([
        { productId: 'product-1', averageRating: '4.25', reviewCount: '4' },
        { productId: 'product-2', averageRating: '5.0000', reviewCount: '1' },
      ]);

      const result = await service.getRatingSummaries(['product-1', 'product-2']);

      expect(ratingQueryBuilderMock.where).toHaveBeenCalledWith(
        'review.product_id IN (:...productIds)',
        { productIds: ['product-1', 'product-2'] },
      );
      expect(result.get('product-1')).toEqual({ averageRating: 4.3, reviewCount: 4 });
      expect(result.get('product-2')).toEqual({ averageRating: 5, reviewCount: 1 });
    });
  });

  describe('findAllForProduct', () => {
    it('평균 별점을 소수 첫째자리로 반올림해서 반환한다', async () => {
      reviewRepository.find.mockResolvedValue([
        { rating: 5, user: { id: 'user-1', name: '홍길동' } },
        { rating: 4, user: { id: 'user-2', name: '김철수' } },
        { rating: 4, user: { id: 'user-3', name: '이영희' } },
      ] as Review[]);

      const result = await service.findAllForProduct('product-1');

      expect(result.totalCount).toBe(3);
      expect(result.averageRating).toBe(4.3);
    });
  });
});
