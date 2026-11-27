import { MigrationInterface, QueryRunner } from 'typeorm';

// 결제 장애 대응 보완에 필요한 컬럼입니다.
// - orders.paymentHoldAt/paymentHoldReason: 가상계좌 입금이 은행 측에서 취소되는 등 결제를
//   다시 확인해야 할 때 발송을 막는 "결제 보류" 표시
// - payments.providerRefundStatus: 가상계좌 환불이 실제 고객 계좌로 입금됐는지(실패 감시)
// 앞선 마이그레이션과 같이 이미 적용된 변경은 건너뜁니다(멱등).
export class PaymentResilience1795754065000 implements MigrationInterface {
  name = 'PaymentResilience1795754065000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 빈 DB(새 개발 환경)는 synchronize가 최신 엔티티로 만들어주므로 건너뜁니다.
    if (!(await queryRunner.hasTable('orders')) || !(await queryRunner.hasTable('payments'))) {
      return;
    }
    if (!(await queryRunner.hasColumn('orders', 'paymentHoldAt'))) {
      await queryRunner.query('ALTER TABLE `orders` ADD `paymentHoldAt` timestamp NULL');
    }
    if (!(await queryRunner.hasColumn('orders', 'paymentHoldReason'))) {
      await queryRunner.query('ALTER TABLE `orders` ADD `paymentHoldReason` varchar(255) NULL');
    }
    if (!(await queryRunner.hasColumn('payments', 'providerRefundStatus'))) {
      await queryRunner.query('ALTER TABLE `payments` ADD `providerRefundStatus` varchar(20) NULL');
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of [
      ['orders', 'paymentHoldAt'],
      ['orders', 'paymentHoldReason'],
      ['payments', 'providerRefundStatus'],
    ]) {
      if (await queryRunner.hasColumn(table, column)) {
        await queryRunner.query(`ALTER TABLE \`${table}\` DROP COLUMN \`${column}\``);
      }
    }
  }
}
