import { MigrationInterface, QueryRunner } from 'typeorm';

// 토스페이먼츠 결제 자동화(가상계좌·카드 승인/환불/웹훅)와 재고 조정 개선에 필요한 스키마
// 변경입니다. SQL은 main 브랜치 스키마와 새 엔티티를 TypeORM으로 비교해 생성한 결과를 그대로
// 옮겼습니다.
//
// 모든 단계가 "이미 적용돼 있으면 건너뛰는" 멱등 구조입니다. 운영 DB에 synchronize가 켜져
// 있었는지(NODE_ENV 설정에 따라 다름) 확실하지 않아, 이미 컬럼이 생긴 상태에서 실행돼도
// 실패하지 않아야 하기 때문입니다. 개발 환경에서는 synchronize가 먼저 돌고 이 마이그레이션은
// 데이터 보정(backfill)만 실제로 수행합니다.
export class TossPaymentAutomation1795751109000 implements MigrationInterface {
  name = 'TossPaymentAutomation1795751109000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 빈 DB(새 개발 환경)에서는 TypeORM이 synchronize보다 마이그레이션을 먼저 실행합니다. 이때는
    // 바꿀 기존 테이블이 없고, 곧이어 synchronize가 최신 엔티티 기준으로 전부 만들어주므로
    // 아무것도 하지 않습니다(운영처럼 이미 테이블이 있는 DB에서만 아래 변경을 적용).
    if (!(await queryRunner.hasTable('payments'))) {
      return;
    }

    // 1) 결제수단/상태 enum. 예전 자리표시자(TOSS/KAKAO_PAY)는 실제로 저장될 수 없었지만
    //    (결제 시작 시 항상 거절), 혹시 남아있다면 마지막 MODIFY가 실패해 바로 드러나도록 둡니다.
    await queryRunner.query(
      "ALTER TABLE `payments` MODIFY `method` enum ('BANK_TRANSFER', 'CARD', 'TOSS', 'KAKAO_PAY', 'VIRTUAL_ACCOUNT') NOT NULL",
    );
    await queryRunner.query(
      "ALTER TABLE `payments` MODIFY `method` enum ('BANK_TRANSFER', 'CARD', 'VIRTUAL_ACCOUNT') NOT NULL",
    );
    await queryRunner.query(
      "ALTER TABLE `payments` MODIFY `status` enum ('PENDING', 'CONFIRMED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELED') NOT NULL DEFAULT 'PENDING'",
    );

    // 2) 결제 컬럼 추가
    const paymentColumns: Array<[string, string]> = [
      ['refundedAmount', "decimal(10,0) NOT NULL DEFAULT '0'"],
      ['providerOrderId', 'varchar(64) NULL'],
      ['providerStatus', 'varchar(30) NULL'],
      ['providerSecret', 'varchar(64) NULL'],
      ['virtualAccountBankCode', 'varchar(10) NULL'],
      ['virtualAccountNumber', 'varchar(30) NULL'],
      ['virtualAccountHolder', 'varchar(100) NULL'],
      ['virtualAccountDueAt', 'timestamp NULL'],
      ['refundRequestBankCode', 'varchar(10) NULL'],
      ['refundRequestAccountNumber', 'varchar(30) NULL'],
      ['refundRequestAccountHolder', 'varchar(60) NULL'],
      ['refundRequestRejectedAt', 'timestamp NULL'],
      ['refundRequestRejectNote', 'varchar(255) NULL'],
    ];
    for (const [column, definition] of paymentColumns) {
      if (!(await queryRunner.hasColumn('payments', column))) {
        await queryRunner.query(`ALTER TABLE \`payments\` ADD \`${column}\` ${definition}`);
      }
    }
    await this.createIndexIfMissing(
      queryRunner,
      'payments',
      'IDX_159e7c298446ff3e15c25b5091',
      'CREATE UNIQUE INDEX `IDX_159e7c298446ff3e15c25b5091` ON `payments` (`providerOrderId`)',
    );

    // 3) 데이터 보정
    // 예전 카드 결제는 payment.id를 토스 orderId로 썼습니다. 웹훅/조회가 providerOrderId로
    // 결제를 찾으므로 그 값을 옮겨둡니다.
    await queryRunner.query(
      "UPDATE `payments` SET `providerOrderId` = `id` WHERE `method` = 'CARD' AND `providerOrderId` IS NULL",
    );
    // 예전 환불은 항상 전액 환불이었습니다.
    await queryRunner.query(
      "UPDATE `payments` SET `refundedAmount` = `amount` WHERE `status` = 'REFUNDED' AND `refundedAmount` = 0",
    );

    // 4) 환불 내역 테이블
    if (!(await queryRunner.hasTable('payment_cancellations'))) {
      await queryRunner.query(
        "CREATE TABLE `payment_cancellations` (`id` varchar(36) NOT NULL, `amount` decimal(10,0) NOT NULL, `reason` varchar(200) NOT NULL, `reasonCategory` enum ('CUSTOMER_CHANGE_OF_MIND', 'OUT_OF_STOCK', 'WRONG_ITEM_SHIPPED', 'DAMAGED_OR_DEFECTIVE', 'DELIVERY_DELAY', 'PAYMENT_TIMEOUT', 'OTHER') NULL, `status` enum ('REQUESTED', 'DONE', 'FAILED') NOT NULL DEFAULT 'REQUESTED', `idempotencyKey` varchar(64) NOT NULL, `providerTransactionKey` varchar(64) NULL, `failureCode` varchar(60) NULL, `failureMessage` varchar(300) NULL, `refundReceiveAccount` json NULL, `refundAccountMasked` varchar(100) NULL, `actorEmail` varchar(255) NULL, `completedAt` timestamp NULL, `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), `payment_id` varchar(36) NULL, INDEX `IDX_dadb6d1e835dec80d1b2aebd33` (`status`), UNIQUE INDEX `IDX_6108d58e3134a1fb219d22b30d` (`idempotencyKey`), PRIMARY KEY (`id`)) ENGINE=InnoDB",
      );
      await queryRunner.query(
        'ALTER TABLE `payment_cancellations` ADD CONSTRAINT `FK_bfea4b8c6189e694c79a00f631b` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
      );
    }

    // 5) 주문 상태 enum(REFUNDED 추가) — 상태 이력 테이블도 같은 enum을 씁니다.
    const orderStatusEnum =
      "enum ('PENDING_PAYMENT', 'PAID', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELED', 'REFUNDED')";
    await queryRunner.query(
      `ALTER TABLE \`orders\` MODIFY \`status\` ${orderStatusEnum} NOT NULL DEFAULT 'PENDING_PAYMENT'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`order_status_histories\` MODIFY \`fromStatus\` ${orderStatusEnum} NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`order_status_histories\` MODIFY \`toStatus\` ${orderStatusEnum} NOT NULL`,
    );

    // 6) 재고: 사유 확장, 메모, 음수 방지(unsigned). 음수 재고가 남아 있으면 unsigned 변경이
    //    실패하므로 먼저 0으로 맞춥니다(정상 흐름에서는 음수가 될 수 없음).
    await queryRunner.query(
      "ALTER TABLE `stock_movements` MODIFY `reason` enum ('ORDER_SALE', 'ORDER_CANCELED_RESTORE', 'ADMIN_ADJUSTMENT', 'RESTOCK', 'DISPOSAL', 'DAMAGE', 'STOCKTAKE', 'RETURN') NOT NULL",
    );
    if (!(await queryRunner.hasColumn('stock_movements', 'memo'))) {
      await queryRunner.query('ALTER TABLE `stock_movements` ADD `memo` varchar(200) NULL');
    }
    await queryRunner.query('UPDATE `products` SET `stock` = 0 WHERE `stock` < 0');
    await queryRunner.query('UPDATE `product_options` SET `stock` = 0 WHERE `stock` < 0');
    await queryRunner.query(
      "ALTER TABLE `products` MODIFY `stock` int UNSIGNED NOT NULL DEFAULT '0'",
    );
    await queryRunner.query(
      "ALTER TABLE `product_options` MODIFY `stock` int UNSIGNED NOT NULL DEFAULT '0'",
    );
  }

  // 되돌리기는 새로 생긴 데이터(가상계좌 정보, 부분환불 내역)를 잃으므로 운영에서는 쓰지
  // 않는 것을 전제로 합니다. 개발 환경에서 이전 스키마로 돌아갈 때만 사용하세요.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("ALTER TABLE `products` MODIFY `stock` int NOT NULL DEFAULT '0'");
    await queryRunner.query(
      "ALTER TABLE `product_options` MODIFY `stock` int NOT NULL DEFAULT '0'",
    );
    if (await queryRunner.hasColumn('stock_movements', 'memo')) {
      await queryRunner.query('ALTER TABLE `stock_movements` DROP COLUMN `memo`');
    }
    if (await queryRunner.hasTable('payment_cancellations')) {
      await queryRunner.query('DROP TABLE `payment_cancellations`');
    }
    const paymentColumns = [
      'refundedAmount',
      'providerOrderId',
      'providerStatus',
      'providerSecret',
      'virtualAccountBankCode',
      'virtualAccountNumber',
      'virtualAccountHolder',
      'virtualAccountDueAt',
      'refundRequestBankCode',
      'refundRequestAccountNumber',
      'refundRequestAccountHolder',
      'refundRequestRejectedAt',
      'refundRequestRejectNote',
    ];
    for (const column of paymentColumns) {
      if (await queryRunner.hasColumn('payments', column)) {
        await queryRunner.query(`ALTER TABLE \`payments\` DROP COLUMN \`${column}\``);
      }
    }
  }

  private async createIndexIfMissing(
    queryRunner: QueryRunner,
    table: string,
    indexName: string,
    createSql: string,
  ): Promise<void> {
    const rows: unknown[] = await queryRunner.query(
      'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1',
      [table, indexName],
    );
    if (rows.length === 0) {
      await queryRunner.query(createSql);
    }
  }
}
