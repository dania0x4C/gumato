import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { GuestOrderLookupDto } from './dto/guest-order-lookup.dto';
import { OrderResponseDto, toOrderResponseDto } from './dto/order-response.dto';

@Controller('api/orders/guest')
export class GuestOrderController {
  constructor(private readonly orderService: OrderService) {}

  // 비회원 주문 남발로 인한 재고 선점(DoS성 악용)을 막기 위해 제한합니다.
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(@Body() dto: CreateOrderDto): Promise<OrderResponseDto> {
    const order = await this.orderService.createOrder(null, dto);
    return toOrderResponseDto(order);
  }

  // 주문번호+연락처 조합 추측 시도를 어렵게 하기 위해 더 엄격하게 제한합니다.
  @Post('lookup')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async lookup(@Body() dto: GuestOrderLookupDto): Promise<OrderResponseDto> {
    const order = await this.orderService.findByOrderNumberForGuest(dto);
    return toOrderResponseDto(order);
  }
}
