import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WishlistItem } from './domain/wishlist-item.entity';
import { Product } from '../product/domain/product.entity';

@Injectable()
export class WishlistService {
  constructor(
    @InjectRepository(WishlistItem)
    private readonly wishlistRepository: Repository<WishlistItem>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  async findAllForUser(userId: string): Promise<WishlistItem[]> {
    return this.wishlistRepository.find({
      where: { user: { id: userId } },
      // 위시리스트에서 바로 장바구니에 담을 수 있으려면 옵션별 재고/가격이 필요합니다.
      relations: ['product.options'],
      order: { createdAt: 'DESC' },
    });
  }

  // 상품 상세 페이지의 찜 버튼이 "이 상품 하나"의 찜 여부만 확인하려고 전체 위시리스트를
  // 매번 불러오던 것을 대체하는, 가벼운 단건 존재 확인용입니다.
  async isWishlisted(userId: string, productId: string): Promise<boolean> {
    const count = await this.wishlistRepository.count({
      where: { product: { id: productId }, user: { id: userId } },
    });
    return count > 0;
  }

  async add(userId: string, productId: string): Promise<WishlistItem> {
    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('상품을 찾을 수 없습니다.');
    }

    const existing = await this.wishlistRepository.findOne({
      where: { product: { id: productId }, user: { id: userId } },
    });
    if (existing) {
      return existing;
    }

    const item = this.wishlistRepository.create({ product, user: { id: userId } as never });
    try {
      return await this.wishlistRepository.save(item);
    } catch (error) {
      // 중복 클릭으로 거의 동시에 두 요청이 들어온 경우를 대비한 DB 유니크 제약 충돌 처리
      if (this.isDuplicateWishlistError(error)) {
        const winner = await this.wishlistRepository.findOne({
          where: { product: { id: productId }, user: { id: userId } },
        });
        if (winner) {
          return winner;
        }
      }
      throw error;
    }
  }

  async remove(userId: string, productId: string): Promise<void> {
    const result = await this.wishlistRepository.delete({
      product: { id: productId },
      user: { id: userId },
    });
    if (result.affected === 0) {
      throw new NotFoundException('찜한 상품 목록에 없습니다.');
    }
  }

  private isDuplicateWishlistError(error: unknown): boolean {
    const code = (error as { code?: string; driverError?: { code?: string } })?.driverError?.code;
    return code === 'ER_DUP_ENTRY';
  }
}
