import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { RestockSubscriptionService } from './restock-subscription.service';
import { AdminRestockSubscriptionQueryDto } from './dto/admin-restock-subscription-query.dto';
import {
  PaginatedAdminRestockSubscriptionsResponseDto,
  toAdminRestockSubscriptionResponseDto,
} from './dto/admin-restock-subscription-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/restock-subscriptions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class RestockSubscriptionAdminController {
  constructor(private readonly restockSubscriptionService: RestockSubscriptionService) {}

  @Get()
  async findAll(
    @Query() query: AdminRestockSubscriptionQueryDto,
  ): Promise<PaginatedAdminRestockSubscriptionsResponseDto> {
    const { items, total } = await this.restockSubscriptionService.findAllForAdmin(query);
    return {
      items: items.map(toAdminRestockSubscriptionResponseDto),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }
}
