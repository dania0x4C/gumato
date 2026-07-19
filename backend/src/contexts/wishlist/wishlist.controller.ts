import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { WishlistService } from './wishlist.service';
import { WishlistItemResponseDto, toWishlistItemResponseDto } from './dto/wishlist-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

@Controller('api/wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(
    private readonly wishlistService: WishlistService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  async findAll(@CurrentUser() currentUser: AuthenticatedUser): Promise<WishlistItemResponseDto[]> {
    const items = await this.wishlistService.findAllForUser(currentUser.userId);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    return items.map((item) => toWishlistItemResponseDto(item, lowStockThreshold));
  }

  // 상품 상세 페이지의 찜 버튼이 전체 목록 대신 단건으로 확인할 때 씁니다.
  @Get(':productId')
  async isWishlisted(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('productId') productId: string,
  ): Promise<{ wishlisted: boolean }> {
    const wishlisted = await this.wishlistService.isWishlisted(currentUser.userId, productId);
    return { wishlisted };
  }

  @Post(':productId')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async add(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('productId') productId: string,
  ): Promise<WishlistItemResponseDto> {
    const item = await this.wishlistService.add(currentUser.userId, productId);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    return toWishlistItemResponseDto(item, lowStockThreshold);
  }

  @Delete(':productId')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('productId') productId: string,
  ): Promise<{ success: boolean }> {
    await this.wishlistService.remove(currentUser.userId, productId);
    return { success: true };
  }
}
