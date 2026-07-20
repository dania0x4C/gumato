import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { GuestOrderLookupDto } from './dto/guest-order-lookup.dto';
import { OrderResponseDto, toOrderResponseDto } from './dto/order-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

@Controller('api/orders')
@UseGuards(JwtAuthGuard)
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.createOrder(currentUser.userId, dto);
    return toOrderResponseDto(order);
  }

  // 주문번호+연락처 조합 추측 시도를 어렵게 하기 위해 더 엄격하게 제한합니다
  // (비회원 주문조회 API와 동일한 이유).
  @Post('claim')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async claim(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: GuestOrderLookupDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.claimGuestOrder(currentUser.userId, dto);
    return toOrderResponseDto(order);
  }

  @Get()
  async findAll(@CurrentUser() currentUser: AuthenticatedUser): Promise<OrderResponseDto[]> {
    const orders = await this.orderService.findAllForUser(currentUser.userId);
    return orders.map(toOrderResponseDto);
  }

  @Get(':id')
  async findOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.findByIdForUser(currentUser.userId, id);
    return toOrderResponseDto(order);
  }

  @Patch(':id/cancel')
  async cancel(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.cancelOrder(currentUser.userId, id, dto.reason);
    return toOrderResponseDto(order);
  }
}
