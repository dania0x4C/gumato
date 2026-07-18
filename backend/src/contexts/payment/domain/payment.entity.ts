import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Order } from '../../order/domain/order.entity';
import { PaymentMethod } from './payment-method.enum';
import { PaymentStatus } from './payment-status.enum';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => Order, { eager: true })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  // 매출 집계가 이 컬럼으로 필터링하므로(WHERE status = 'CONFIRMED') 인덱스를 둡니다.
  @Index()
  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
  status: PaymentStatus;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  amount: number;

  @Column()
  depositorName: string;

  // 매출 집계가 이 컬럼으로 기간을 그룹핑/필터링하므로 인덱스를 둡니다.
  @Index()
  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date | null;

  // 기간별 환불 통계 집계가 이 컬럼으로 그룹핑/필터링하므로 인덱스를 둡니다.
  @Index()
  @Column({ type: 'timestamp', nullable: true })
  refundedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
