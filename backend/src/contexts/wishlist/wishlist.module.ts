import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WishlistItem } from './domain/wishlist-item.entity';
import { Product } from '../product/domain/product.entity';
import { WishlistService } from './wishlist.service';
import { WishlistController } from './wishlist.controller';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [TypeOrmModule.forFeature([WishlistItem, Product]), SettingsModule],
  controllers: [WishlistController],
  providers: [WishlistService],
})
export class WishlistModule {}
