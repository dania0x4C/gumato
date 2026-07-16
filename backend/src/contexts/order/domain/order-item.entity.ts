import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity';
import { Product } from '../../product/domain/product.entity';
import { ProductOption } from '../../product/domain/product-option.entity';

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @ManyToOne(() => Product, { eager: true })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  // 무게/수량 단위 옵션을 선택하지 않은 주문(옵션 미사용 상품)은 null입니다.
  @ManyToOne(() => ProductOption, { eager: true, nullable: true })
  @JoinColumn({ name: 'product_option_id' })
  productOption: ProductOption | null;

  @Column()
  productName: string;

  @Column({ type: 'varchar', nullable: true })
  optionName: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  unitPrice: number;

  @Column({ type: 'int' })
  quantity: number;
}
