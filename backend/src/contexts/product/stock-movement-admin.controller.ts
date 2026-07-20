import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { StockMovementService } from './stock-movement.service';
import { StockMovementQueryDto } from './dto/stock-movement-query.dto';
import {
  StockMovementListResponseDto,
  toStockMovementResponseDto,
} from './dto/stock-movement-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

const DEFAULT_STOCK_MOVEMENT_LIMIT = 50;

@Controller('api/admin/products/:productId/stock-movements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class StockMovementAdminController {
  constructor(private readonly stockMovementService: StockMovementService) {}

  @Get()
  async findByProduct(
    @Param('productId') productId: string,
    @Query() query: StockMovementQueryDto,
  ): Promise<StockMovementListResponseDto> {
    const { items, hasMore } = await this.stockMovementService.findByProduct(
      productId,
      query.limit ?? DEFAULT_STOCK_MOVEMENT_LIMIT,
    );
    return { items: items.map(toStockMovementResponseDto), hasMore };
  }
}
