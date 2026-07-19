import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { WishlistService } from './wishlist.service';
import { WishlistItem } from './domain/wishlist-item.entity';
import { Product } from '../product/domain/product.entity';

describe('WishlistService', () => {
  let wishlistRepository: jest.Mocked<
    Pick<Repository<WishlistItem>, 'find' | 'findOne' | 'create' | 'save' | 'delete' | 'count'>
  >;
  let productRepository: jest.Mocked<Pick<Repository<Product>, 'findOne'>>;
  let service: WishlistService;

  beforeEach(() => {
    wishlistRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
      delete: jest.fn(),
      count: jest.fn(),
    };
    productRepository = { findOne: jest.fn() };
    service = new WishlistService(
      wishlistRepository as unknown as Repository<WishlistItem>,
      productRepository as unknown as Repository<Product>,
    );
  });

  describe('add', () => {
    it('존재하지 않는 상품이면 거부한다', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expect(service.add('user-1', 'missing')).rejects.toThrow(NotFoundException);
    });

    it('이미 찜한 상품이면 새로 만들지 않고 기존 항목을 반환한다', async () => {
      productRepository.findOne.mockResolvedValue({ id: 'p1' } as Product);
      const existing = { id: 'wish-1' } as WishlistItem;
      wishlistRepository.findOne.mockResolvedValue(existing);

      const result = await service.add('user-1', 'p1');

      expect(result).toBe(existing);
      expect(wishlistRepository.save).not.toHaveBeenCalled();
    });

    it('처음 찜하는 상품이면 새로 저장한다', async () => {
      productRepository.findOne.mockResolvedValue({ id: 'p1' } as Product);
      wishlistRepository.findOne.mockResolvedValue(null);

      await service.add('user-1', 'p1');

      expect(wishlistRepository.save).toHaveBeenCalled();
    });
  });

  describe('isWishlisted', () => {
    it('찜한 상품이면 true를 반환한다', async () => {
      wishlistRepository.count.mockResolvedValue(1);

      await expect(service.isWishlisted('user-1', 'p1')).resolves.toBe(true);
    });

    it('찜하지 않은 상품이면 false를 반환한다', async () => {
      wishlistRepository.count.mockResolvedValue(0);

      await expect(service.isWishlisted('user-1', 'p1')).resolves.toBe(false);
    });
  });

  describe('remove', () => {
    it('찜한 적 없는 상품을 해제하려 하면 거부한다', async () => {
      wishlistRepository.delete.mockResolvedValue({ affected: 0, raw: {} });

      await expect(service.remove('user-1', 'p1')).rejects.toThrow(NotFoundException);
    });

    it('찜한 상품을 해제한다', async () => {
      wishlistRepository.delete.mockResolvedValue({ affected: 1, raw: {} });

      await expect(service.remove('user-1', 'p1')).resolves.toBeUndefined();
    });
  });
});
