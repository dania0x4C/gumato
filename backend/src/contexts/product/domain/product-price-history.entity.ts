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

// 상품이 "지금 가격이 얼마"인지만 남고 "언제 얼마에서 얼마로 바뀌었는지"는 남지 않던
// 것을 보완하기 위한 가격 변동 이력입니다(재고 이력 stock_movements와 동일한 설계 —
// Product.price/costPrice는 조회가 압도적으로 많은 hot path라 그대로 단일 컬럼으로
// 두고, 변경될 때만 이 테이블에 한 줄씩 추가합니다). 주문/환불은 이 이력과 무관하게
// OrderItem에 이미 구매 시점 가격을 스냅샷해두므로 항상 구매 당시 금액대로 처리됩니다.
@Entity('product_price_history')
export class ProductPriceHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Product, { eager: true })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  oldPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  newPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  oldCostPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  newCostPrice: number;

  @Column()
  actorEmail: string;

  @CreateDateColumn()
  createdAt: Date;
}
