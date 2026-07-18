import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { WishlistService } from './wishlist.service';
import { WishlistItemResponseDto, toWishlistItemResponseDto } from './dto/wishlist-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

@Controller('api/wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  async findAll(@CurrentUser() currentUser: AuthenticatedUser): Promise<WishlistItemResponseDto[]> {
    const items = await this.wishlistService.findAllForUser(currentUser.userId);
    return items.map(toWishlistItemResponseDto);
  }

  @Post(':productId')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async add(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('productId') productId: string,
  ): Promise<WishlistItemResponseDto> {
    const item = await this.wishlistService.add(currentUser.userId, productId);
    return toWishlistItemResponseDto(item);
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
