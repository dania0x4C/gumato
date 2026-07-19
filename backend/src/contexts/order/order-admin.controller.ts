import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { OrderService } from './order.service';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AdminCancelOrderDto } from './dto/admin-cancel-order.dto';
import { RegisterShipmentDto } from './dto/register-shipment.dto';
import { OrderResponseDto, toOrderResponseDto } from './dto/order-response.dto';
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
  async findAll(): Promise<OrderResponseDto[]> {
    const orders = await this.orderService.findAllForAdmin();
    return orders.map(toOrderResponseDto);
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
