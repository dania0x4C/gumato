import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { StockMovementService } from './stock-movement.service';
import {
  StockMovementResponseDto,
  toStockMovementResponseDto,
} from './dto/stock-movement-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/products/:productId/stock-movements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class StockMovementAdminController {
  constructor(private readonly stockMovementService: StockMovementService) {}

  @Get()
  async findByProduct(@Param('productId') productId: string): Promise<StockMovementResponseDto[]> {
    const movements = await this.stockMovementService.findByProduct(productId);
    return movements.map(toStockMovementResponseDto);
  }
}
