import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { OrderService } from './order.service';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AdminCancelOrderDto } from './dto/admin-cancel-order.dto';
import { RegisterShipmentDto } from './dto/register-shipment.dto';
import { OrderResponseDto, toOrderResponseDto } from './dto/order-response.dto';
import { AdminOrderQueryDto } from './dto/admin-order-query.dto';
import { AdminOrderExportQueryDto } from './dto/admin-order-export-query.dto';
import { PaginatedOrdersResponseDto } from './dto/paginated-orders-response.dto';
import { OrderStatsResponseDto } from './dto/order-stats-response.dto';
import {
  AdminOrderExportResponseDto,
  toAdminOrderExportResponseDto,
} from './dto/admin-order-export-response.dto';
import {
  OrderHistoryResponseDto,
  toOrderHistoryResponseDto,
} from './dto/order-history-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class OrderAdminController {
  constructor(private readonly orderService: OrderService) {}

  @Get()
  async findAll(@Query() query: AdminOrderQueryDto): Promise<PaginatedOrdersResponseDto> {
    const { items, total } = await this.orderService.findAllForAdmin(query);
    return {
      items: items.map(toOrderResponseDto),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  // :id 라우트보다 먼저 선언해야 합니다. 그렇지 않으면 "stats"가 주문 id로 잘못 매칭됩니다.
  @Get('stats')
  async stats(): Promise<OrderStatsResponseDto> {
    return this.orderService.getOrderStatsForAdmin();
  }

  // :id 라우트보다 먼저 선언해야 합니다. 그렇지 않으면 "export"가 주문 id로 잘못 매칭됩니다.
  @Get('export')
  async export(@Query() query: AdminOrderExportQueryDto): Promise<AdminOrderExportResponseDto[]> {
    const rows = await this.orderService.findAllForAdminExport(
      query.search,
      query.status,
      query.sortBy,
    );
    return rows.map((row) =>
      toAdminOrderExportResponseDto(row.order, row.depositorName, row.paymentConfirmedAt),
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<OrderResponseDto> {
    const order = await this.orderService.findByIdOrFail(id);
    return toOrderResponseDto(order);
  }

  @Get(':id/history')
  async findHistory(@Param('id') id: string): Promise<OrderHistoryResponseDto[]> {
    const history = await this.orderService.findHistory(id);
    return history.map(toOrderHistoryResponseDto);
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.updateStatus(id, dto.status, currentUser.email);
    return toOrderResponseDto(order);
  }

  @Patch(':id/cancel')
  async cancel(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminCancelOrderDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.cancelOrderAsAdmin(
      id,
      dto.reason,
      currentUser.email,
      dto.reasonCategory,
    );
    return toOrderResponseDto(order);
  }

  @Patch(':id/shipment')
  async registerShipment(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RegisterShipmentDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.registerShipment(
      id,
      dto.courier,
      dto.trackingNumber,
      currentUser.email,
    );
    return toOrderResponseDto(order);
  }
}
