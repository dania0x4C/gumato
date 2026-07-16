import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OrderService } from './order.service';

@Injectable()
export class OrderExpirationTask {
  private readonly logger = new Logger(OrderExpirationTask.name);

  constructor(private readonly orderService: OrderService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleExpiredOrders(): Promise<void> {
    const canceledCount = await this.orderService.expireOverdueOrders();
    if (canceledCount > 0) {
      this.logger.log(`입금 기한 초과로 ${canceledCount}건의 주문을 자동 취소했습니다.`);
    }
  }
}
