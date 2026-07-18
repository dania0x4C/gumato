import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../user/domain/user.entity';
import { OrderStatus } from './order-status.enum';
import { OrderItem } from './order-item.entity';

// 입금기한 자동취소 크론(expireOverdueOrders)이 'WHERE status = PENDING_PAYMENT AND
// paymentDueAt < now()'로 주기적으로 스캔하므로, 두 컬럼을 함께 인덱싱합니다.
@Index(['status', 'paymentDueAt'])
@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // 비회원 주문은 user가 없습니다. 이 경우 orderNumber + recipientPhone으로 본인 확인을 합니다.
  @ManyToOne(() => User, { eager: true, nullable: true })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  @Column({ unique: true })
  orderNumber: string;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING_PAYMENT })
  status: OrderStatus;

  // 상품 금액 합계(배송비 제외)입니다. totalAmount = itemsAmount + shippingFee.
  @Column({ type: 'decimal', precision: 10, scale: 0, default: 0 })
  itemsAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 0, default: 0 })
  shippingFee: number;

  // 적용된 쿠폰이 있다면 그 코드를 남깁니다(쿠폰이 나중에 수정/비활성화되어도 주문 시점
  // 기록은 그대로 남아야 하므로 FK가 아닌 일반 컬럼입니다).
  @Column({ type: 'varchar', nullable: true })
  couponCode: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 0, default: 0 })
  discountAmount: number;

  // totalAmount = itemsAmount + shippingFee - discountAmount.
  @Column({ type: 'decimal', precision: 10, scale: 0 })
  totalAmount: number;

  @Column()
  recipientName: string;

  @Column()
  recipientPhone: string;

  @Column()
  shippingAddress: string;

  @Column({ type: 'varchar', nullable: true })
  cancelReason: string | null;

  @Column({ type: 'timestamp', nullable: true })
  canceledAt: Date | null;

  // 택배사 API 계약 전까지는 관리자가 직접 입력하는 수동 등록 방식입니다.
  @Column({ type: 'varchar', nullable: true })
  courier: string | null;

  @Column({ type: 'varchar', nullable: true })
  trackingNumber: string | null;

  // 무통장입금 대기 주문이 이 시각을 넘기면 자동으로 취소되고 재고가 복구됩니다.
  @Column({ type: 'timestamp', nullable: true })
  paymentDueAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  shippedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt: Date | null;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true, eager: true })
  items: OrderItem[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
