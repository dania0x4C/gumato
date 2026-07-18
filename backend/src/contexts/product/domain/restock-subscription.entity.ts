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

// 로그인 여부와 무관하게 연락처(이메일 또는 전화번호) 하나만으로 신청할 수 있습니다.
// 계정을 만들지 않고도 재입고 알림을 받을 수 있게 하기 위해서입니다.
@Entity('restock_subscriptions')
export class RestockSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Product, { eager: true })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @ManyToOne(() => ProductOption, { eager: true, nullable: true })
  @JoinColumn({ name: 'product_option_id' })
  productOption: ProductOption | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  // 재입고 알림을 보내고 나면 true로 바꿔, 이후 재입고 때 중복으로 다시 보내지 않습니다.
  @Column({ default: false })
  notified: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
