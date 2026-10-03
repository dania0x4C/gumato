import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { PaymentStatus } from '../payment/domain/payment-status.enum';

// product_sales_stats(인기순 정렬용 판매 수량 집계)를 주기적으로 다시 계산합니다.
// 실시간 반영(결제 확인/환불 시점마다 카운터 증감) 대신 주기적 재계산을 택한 이유:
// 판매 수량을 바꾸는 경로(결제 확인, 환불, 결제 후 취소 등)가 여러 컨텍스트에 흩어져 있어
// 하나라도 빠뜨리면 값이 조용히 어긋나는데, 재계산 방식은 매번 원본에서 새로 구하므로
// 어긋날 일이 구조적으로 없습니다. 대신 인기순 반영이 최대 10분 늦을 수 있습니다.
@Injectable()
export class ProductSalesStatsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProductSalesStatsService.name);

  constructor(private readonly dataSource: DataSource) {}

  // 서버 기동 직후에도 인기순이 비어있지 않도록 한 번 채웁니다. 기동 자체를 막지 않도록
  // 기다리지 않고(fire-and-forget) 실패는 로그만 남깁니다.
  onApplicationBootstrap(): void {
    void this.refreshSafely();
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleRefresh(): Promise<void> {
    await this.refreshSafely();
  }

  // 한 트랜잭션 안에서 지우고 다시 채웁니다 — InnoDB 일관된 읽기 덕분에 재계산 중에도
  // 인기순 조회는 커밋 전까지 이전 집계를 그대로 보므로, 빈 테이블이 노출되지 않습니다.
  async refresh(): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query('DELETE FROM product_sales_stats');
      await manager.query(
        `INSERT INTO product_sales_stats (productId, soldQuantity, refreshedAt)
         SELECT item.product_id, SUM(item.quantity), NOW()
         FROM order_items item
         INNER JOIN payments payment ON payment.order_id = item.order_id
         WHERE payment.status = ? AND item.product_id IS NOT NULL
         GROUP BY item.product_id`,
        [PaymentStatus.CONFIRMED],
      );
    });
  }

  private async refreshSafely(): Promise<void> {
    try {
      await this.refresh();
    } catch (error) {
      this.logger.error(`인기순 판매 수량 집계 갱신 실패: ${error}`);
    }
  }
}
