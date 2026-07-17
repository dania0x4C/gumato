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
  ADMIN_ADJUSTMENT = 'ADMIN_ADJUSTMENT',
}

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

  @CreateDateColumn()
  createdAt: Date;
}
