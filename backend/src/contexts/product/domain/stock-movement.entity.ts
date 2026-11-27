import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Product } from './product.entity';
import { ProductOption } from './product-option.entity';

export enum StockMovementReason {
  ORDER_SALE = 'ORDER_SALE',
  ORDER_CANCELED_RESTORE = 'ORDER_CANCELED_RESTORE',
  // 예전 방식(재고 값을 직접 덮어쓰기)으로 기록된 조정입니다. 신규 조정은 아래 사유를 씁니다.
  ADMIN_ADJUSTMENT = 'ADMIN_ADJUSTMENT',
  // 입고(신규 매입·초기 등록)
  RESTOCK = 'RESTOCK',
  // 신선도 저하 등으로 판매하지 못하고 버린 수량
  DISPOSAL = 'DISPOSAL',
  // 보관·포장 중 파손
  DAMAGE = 'DAMAGE',
  // 실사(실제 수량 확인) 결과에 맞춘 보정. 증가/감소 모두 가능
  STOCKTAKE = 'STOCKTAKE',
  // 반품받은 상품을 다시 판매 가능 재고로 넣은 경우
  RETURN = 'RETURN',
}

// 관리자 재고 조정에서 고를 수 있는 사유와, 사유별로 허용되는 변동 방향입니다.
export const ADJUSTMENT_REASON_DIRECTION: Partial<
  Record<StockMovementReason, 'increase' | 'decrease' | 'any'>
> = {
  [StockMovementReason.RESTOCK]: 'increase',
  [StockMovementReason.RETURN]: 'increase',
  [StockMovementReason.DISPOSAL]: 'decrease',
  [StockMovementReason.DAMAGE]: 'decrease',
  [StockMovementReason.STOCKTAKE]: 'any',
};

// 재고가 "지금 몇 개"만 남고 "언제 왜 바뀌었는지"는 남지 않던 것을 보완하기 위한
// 입출고 이력입니다. 판매/취소복구/관리자 수동조정 시점마다 한 줄씩 기록됩니다.
@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Product, { eager: true })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @ManyToOne(() => ProductOption, { eager: true, nullable: true })
  @JoinColumn({ name: 'product_option_id' })
  productOption: ProductOption | null;

  @Column({ type: 'enum', enum: StockMovementReason })
  reason: StockMovementReason;

  // 양수 = 입고/복구, 음수 = 판매/차감
  @Column({ type: 'int' })
  quantityChange: number;

  // 변경 직후 재고 수량 (당시 상태를 그대로 남겨 감사에 활용)
  @Column({ type: 'int' })
  stockAfter: number;

  // 주문으로 인한 변동이면 주문 id를 남깁니다. orders는 하드 삭제되지 않지만,
  // 재고 이력은 주문과 독립적으로 남아야 하므로 FK가 아닌 일반 컬럼으로 둡니다.
  @Column({ type: 'varchar', nullable: true })
  orderId: string | null;

  // 관리자가 직접 조정한 경우에만 채워집니다.
  @Column({ type: 'varchar', nullable: true })
  actorEmail: string | null;

  // 조정 사유의 구체적인 메모입니다(예: "거래처 A 입고분", "냉장고 고장으로 폐기").
  @Column({ type: 'varchar', length: 200, nullable: true })
  memo: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
