import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Product } from './product.entity';

// 무게/수량 단위별 구매 옵션입니다. (예: "1kg", "3kg", "10개입")
@Entity('product_options')
export class ProductOption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column()
  name: string;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  price: number;

  // 옵션마다 무게/수량이 달라 원가도 다를 수 있어 별도로 둡니다. 비워두면 상품의
  // 기본 원가(product.costPrice)를 그대로 씁니다.
  @Column({ type: 'decimal', precision: 10, scale: 0, nullable: true })
  costPrice: number | null;

  // unsigned: 동시성 버그나 잘못된 조정으로 재고가 음수가 되는 것을 DB가 마지막으로 막습니다.
  @Column({ type: 'int', unsigned: true, default: 0 })
  stock: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
