import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ProductPriceHistoryService } from './product-price-history.service';
import { ProductPriceHistoryQueryDto } from './dto/product-price-history-query.dto';
import {
  ProductPriceHistoryListResponseDto,
  toProductPriceHistoryResponseDto,
} from './dto/product-price-history-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

const DEFAULT_PRICE_HISTORY_LIMIT = 50;

@Controller('api/admin/products/:productId/price-history')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ProductPriceHistoryAdminController {
  constructor(private readonly priceHistoryService: ProductPriceHistoryService) {}

  @Get()
  async findByProduct(
    @Param('productId') productId: string,
    @Query() query: ProductPriceHistoryQueryDto,
  ): Promise<ProductPriceHistoryListResponseDto> {
    const { items, hasMore } = await this.priceHistoryService.findByProduct(
      productId,
      query.limit ?? DEFAULT_PRICE_HISTORY_LIMIT,
    );
    return { items: items.map(toProductPriceHistoryResponseDto), hasMore };
  }
}
