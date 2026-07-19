import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { RestockSubscriptionService } from './restock-subscription.service';
import { RestockSubscription } from './domain/restock-subscription.entity';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { WishlistItem } from '../wishlist/domain/wishlist-item.entity';
import { EmailService } from '../../core/email/email.interface';
import { NotificationService } from '../../core/notification/notification.interface';

describe('RestockSubscriptionService', () => {
  let repository: jest.Mocked<
    Pick<Repository<RestockSubscription>, 'findOne' | 'find' | 'create' | 'save'>
  >;
  let productRepository: jest.Mocked<Pick<Repository<Product>, 'findOne'>>;
  let productOptionRepository: jest.Mocked<Pick<Repository<ProductOption>, 'findOne'>>;
  let wishlistItemRepository: jest.Mocked<Pick<Repository<WishlistItem>, 'find'>>;
  let emailService: jest.Mocked<EmailService>;
  let notificationService: jest.Mocked<NotificationService>;
  let service: RestockSubscriptionService;

  beforeEach(() => {
    repository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    productRepository = { findOne: jest.fn() };
    productOptionRepository = { findOne: jest.fn() };
    wishlistItemRepository = { find: jest.fn() };
    emailService = { send: jest.fn().mockResolvedValue(undefined) };
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };

    service = new RestockSubscriptionService(
      repository as unknown as Repository<RestockSubscription>,
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      wishlistItemRepository as unknown as Repository<WishlistItem>,
      emailService,
      notificationService,
    );
  });

  describe('subscribe', () => {
    it('존재하지 않는 상품이면 거부한다', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expect(service.subscribe('missing', undefined, 'customer@example.com')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('이미 재고가 있는 상품이면 거부한다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 5,
      } as Product);

      await expect(service.subscribe('p1', undefined, 'customer@example.com')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('이메일도 전화번호도 아니면 거부한다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
      } as Product);

      await expect(service.subscribe('p1', undefined, '아무말')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('이메일 형식이면 email 필드에 저장한다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
      } as Product);
      repository.findOne.mockResolvedValue(null);

      await service.subscribe('p1', undefined, 'customer@example.com');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'customer@example.com', phone: null }),
      );
    });

    it('전화번호 형식이면 phone 필드에 저장한다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
      } as Product);
      repository.findOne.mockResolvedValue(null);

      await service.subscribe('p1', undefined, '010-1234-5678');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '010-1234-5678', email: null }),
      );
    });

    it('이미 같은 연락처로 신청되어 있으면 중복으로 저장하지 않는다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
      } as Product);
      repository.findOne.mockResolvedValue({ id: 'existing' } as RestockSubscription);

      await service.subscribe('p1', undefined, 'customer@example.com');

      expect(repository.save).not.toHaveBeenCalled();
    });

    it('옵션 재고 기준으로 판단하고, 존재하지 않는 옵션이면 거부한다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 10,
      } as Product);
      productOptionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.subscribe('p1', 'missing-option', 'customer@example.com'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('autoSubscribeWishlistedUsers', () => {
    it('찜한 회원이 없으면 아무 것도 하지 않는다', async () => {
      wishlistItemRepository.find.mockResolvedValue([]);

      await service.autoSubscribeWishlistedUsers('p1');

      expect(repository.save).not.toHaveBeenCalled();
    });

    it('찜한 회원 전원을 재입고 알림에 등록한다', async () => {
      wishlistItemRepository.find.mockResolvedValue([
        { user: { email: 'a@example.com' } },
        { user: { email: 'b@example.com' } },
      ] as never);
      productRepository.findOne.mockResolvedValue({ id: 'p1' } as Product);
      repository.find.mockResolvedValue([]);

      await service.autoSubscribeWishlistedUsers('p1');

      expect(repository.save).toHaveBeenCalledWith([
        expect.objectContaining({ email: 'a@example.com', productOption: null }),
        expect.objectContaining({ email: 'b@example.com', productOption: null }),
      ]);
    });

    it('이미 등록된 이메일은 중복으로 다시 등록하지 않는다', async () => {
      wishlistItemRepository.find.mockResolvedValue([
        { user: { email: 'a@example.com' } },
        { user: { email: 'b@example.com' } },
      ] as never);
      productRepository.findOne.mockResolvedValue({ id: 'p1' } as Product);
      repository.find.mockResolvedValue([{ email: 'a@example.com' }] as never);

      await service.autoSubscribeWishlistedUsers('p1');

      expect(repository.save).toHaveBeenCalledWith([
        expect.objectContaining({ email: 'b@example.com' }),
      ]);
    });
  });

  describe('notifySubscribers', () => {
    it('알림 미발송 구독자에게 이메일/SMS 채널로 각각 보내고, notified를 true로 갱신한다', async () => {
      const subscriptions = [
        {
          id: 'sub-1',
          product: { name: '사과' },
          productOption: null,
          email: 'customer@example.com',
          phone: null,
          notified: false,
        },
        {
          id: 'sub-2',
          product: { name: '사과' },
          productOption: null,
          email: null,
          phone: '010-1234-5678',
          notified: false,
        },
      ] as unknown as RestockSubscription[];
      repository.find.mockResolvedValue(subscriptions);

      await service.notifySubscribers('p1', null);

      expect(emailService.send).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        expect.stringContaining('사과'),
      );
      expect(notificationService.send).toHaveBeenCalledWith(
        '010-1234-5678',
        expect.stringContaining('사과'),
      );
      expect(repository.save).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'sub-1', notified: true }),
        expect.objectContaining({ id: 'sub-2', notified: true }),
      ]);
    });

    it('구독자가 없으면 아무것도 하지 않는다', async () => {
      repository.find.mockResolvedValue([]);

      await service.notifySubscribers('p1', null);

      expect(emailService.send).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    });
  });
});
