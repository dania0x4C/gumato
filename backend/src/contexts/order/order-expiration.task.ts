import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OrderService } from './order.service';

@Injectable()
export class OrderExpirationTask {
  private readonly logger = new Logger(OrderExpirationTask.name);

  constructor(private readonly orderService: OrderService) {}

  // 입금 확인이 수동(관리자가 직접 계좌를 보고 확인)이라, 실제로는 입금됐는데
  // 관리자가 미처 확인하지 못한 사이에 기한이 지나 자동취소되면 그게 더 큰 문제입니다
  // (돈은 받았는데 주문은 취소된 상태). 그래서 이 자동취소는 지금 꺼둡니다.
  // OrderService.expireOverdueOrders() 로직 자체는 남겨뒀으니, 나중에 은행 API 등으로
  // 입금을 실시간으로 확인할 수 있게 되면(그래서 "진짜 입금 안 된 주문"만 걸러낼 수
  // 있으면) 아래 @Cron을 다시 붙이면 됩니다.
  //
  // @Cron(CronExpression.EVERY_5_MINUTES)
  // async handleExpiredOrders(): Promise<void> {
  //   const canceledCount = await this.orderService.expireOverdueOrders();
  //   if (canceledCount > 0) {
  //     this.logger.log(`입금 기한 초과로 ${canceledCount}건의 주문을 자동 취소했습니다.`);
  //   }
  // }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handlePaymentReminders(): Promise<void> {
    const remindedCount = await this.orderService.sendPaymentReminders();
    if (remindedCount > 0) {
      this.logger.log(`입금 기한 임박으로 ${remindedCount}건에 리마인드 문자를 발송했습니다.`);
    }
  }
}
