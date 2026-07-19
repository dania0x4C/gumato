import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ReviewService } from './review.service';
import { Review } from './domain/review.entity';
import { OrderItem } from '../order/domain/order-item.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('ReviewService', () => {
  const dto = { productId: 'product-1', rating: 5, content: '아주 좋아요' };

  let reviewRepository: jest.Mocked<
    Pick<Repository<Review>, 'find' | 'findOne' | 'create' | 'save' | 'delete' | 'findAndCount'>
  >;
  let orderItemRepository: jest.Mocked<Pick<Repository<OrderItem>, 'createQueryBuilder'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let queryBuilderMock: {
    innerJoin: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    getExists: jest.Mock;
  };
  let service: ReviewService;

  beforeEach(() => {
    queryBuilderMock = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn(),
    };
    reviewRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'review-1', ...value })),
      delete: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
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
    it('배송완료된 구매 이력이 없으면 리뷰 작성을 거부한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(false);

      await expect(service.create('user-1', dto)).rejects.toThrow(BadRequestException);
      expect(reviewRepository.save).not.toHaveBeenCalled();
    });

    it('이미 리뷰를 작성한 상품이면 중복 작성을 거부한다', async () => {
      queryBuilderMock.getExists.mockResolvedValue(true);
      reviewRepository.findOne.mockResolvedValue({ id: 'review-1' } as Review);

      await expect(service.create('user-1', dto)).rejects.toThrow(ConflictException);
      expect(reviewRepository.save).not.toHaveBeenCalled();
    });

    it('배송완료 구매 이력이 있고 첫 리뷰면 정상 생성된다', async () => {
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
