import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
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
    configService = { get: jest.fn().mockReturnValue('http://localhost:3001') };

    service = new RestockSubscriptionService(
      repository as unknown as Repository<RestockSubscription>,
      productRepository as unknown as Repository<Product>,
      productOptionRepository as unknown as Repository<ProductOption>,
      wishlistItemRepository as unknown as Repository<WishlistItem>,
      emailService,
      notificationService,
      configService as unknown as ConfigService,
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

    it('이메일 형식이면 email 필드에 저장하고, 미확인(verifiedAt: null) 상태로 확인 메일을 보낸다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
        name: '사과',
      } as Product);
      repository.findOne.mockResolvedValue(null);

      await service.subscribe('p1', undefined, 'customer@example.com');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'customer@example.com',
          phone: null,
          verifiedAt: null,
          verificationTokenHash: expect.any(String),
        }),
      );
      expect(emailService.send).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        expect.stringContaining('restock-subscriptions/confirm?token='),
      );
    });

    it('전화번호 형식이면 phone 필드에 저장하고 확인 문자를 보낸다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
        name: '사과',
      } as Product);
      repository.findOne.mockResolvedValue(null);

      await service.subscribe('p1', undefined, '010-1234-5678');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '010-1234-5678', email: null, verifiedAt: null }),
      );
      expect(notificationService.send).toHaveBeenCalledWith(
        '010-1234-5678',
        expect.stringContaining('restock-subscriptions/confirm?token='),
      );
    });

    it('이미 확인된 신청이 있으면 다시 저장하거나 알림을 보내지 않는다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
        name: '사과',
      } as Product);
      repository.findOne.mockResolvedValue({
        id: 'existing',
        verifiedAt: new Date(),
      } as RestockSubscription);

      await service.subscribe('p1', undefined, 'customer@example.com');

      expect(repository.save).not.toHaveBeenCalled();
      expect(emailService.send).not.toHaveBeenCalled();
    });

    it('아직 확인하지 않은 신청이 남아있으면 저장은 되돌리지 않고(update) 확인 메시지를 다시 보낸다', async () => {
      productRepository.findOne.mockResolvedValue({
        id: 'p1',
        isActive: true,
        stock: 0,
        name: '사과',
      } as Product);
      const existing = {
        id: 'existing',
        email: 'customer@example.com',
        phone: null,
        product: { name: '사과' },
        productOption: null,
        verifiedAt: null,
        verificationTokenHash: 'old-hash',
      } as unknown as RestockSubscription;
      repository.findOne.mockResolvedValue(existing);

      await service.subscribe('p1', undefined, 'customer@example.com');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'existing', verificationTokenHash: expect.any(String) }),
      );
      expect(existing.verificationTokenHash).not.toBe('old-hash');
      expect(emailService.send).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        expect.stringContaining('restock-subscriptions/confirm?token='),
      );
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
        expect.objectContaining({
          email: 'a@example.com',
          productOption: null,
          verifiedAt: expect.any(Date),
        }),
        expect.objectContaining({
          email: 'b@example.com',
          productOption: null,
          verifiedAt: expect.any(Date),
        }),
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

  describe('confirm', () => {
    it('유효한 토큰이면 verifiedAt을 채우고 토큰을 폐기한다', async () => {
      const subscription = {
        id: 'sub-1',
        verifiedAt: null,
        verificationTokenHash: 'some-hash',
      } as unknown as RestockSubscription;
      repository.findOne.mockResolvedValue(subscription);

      await service.confirm('raw-token');

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ verifiedAt: expect.any(Date), verificationTokenHash: null }),
      );
    });

    it('유효하지 않은 토큰이면 거부한다', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.confirm('bad-token')).rejects.toThrow(NotFoundException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('notifySubscribers', () => {
    it('확인된(verifiedAt 있음) 구독자에게만 이메일/SMS 채널로 보내고, notified를 true로 갱신한다', async () => {
      const subscriptions = [
        {
          id: 'sub-1',
          product: { name: '사과' },
          productOption: null,
          email: 'customer@example.com',
          phone: null,
          notified: false,
          verifiedAt: new Date(),
        },
        {
          id: 'sub-2',
          product: { name: '사과' },
          productOption: null,
          email: null,
          phone: '010-1234-5678',
          notified: false,
          verifiedAt: new Date(),
        },
      ] as unknown as RestockSubscription[];
      repository.find.mockResolvedValue(subscriptions);

      await service.notifySubscribers('p1', null);

      expect(repository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ verifiedAt: expect.anything() }),
        }),
      );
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
