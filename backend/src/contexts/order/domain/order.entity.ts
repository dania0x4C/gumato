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
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

// 결제기한 자동취소 크론(PaymentMaintenanceTask → findOverdueOrders)이 'WHERE status = PENDING_PAYMENT AND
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

  // 선택 입력입니다. 특히 비회원 주문에서, SMS를 놓치거나 실패해도 이메일로 주문
  // 확인을 다시 받아볼 수 있도록 합니다.
  @Column({ type: 'varchar', nullable: true })
  recipientEmail: string | null;

  @Column()
  shippingAddress: string;

  // 택배 기사님께 전달할 요청사항(선택)입니다. 송장 출력·엑셀 내보내기 때 함께 확인합니다.
  @Column({ type: 'varchar', length: 100, nullable: true })
  deliveryMessage: string | null;

  @Column({ type: 'varchar', nullable: true })
  cancelReason: string | null;

  // 자유 텍스트인 cancelReason과 별개로, 취소 건수를 근본 원인별로 집계할 수 있도록
  // 분류값을 함께 남깁니다.
  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  cancelReasonCategory: CancellationReasonCategory | null;

  @Column({ type: 'timestamp', nullable: true })
  canceledAt: Date | null;

  // 택배사 API 계약 전까지는 관리자가 직접 입력하는 수동 등록 방식입니다.
  @Column({ type: 'varchar', nullable: true })
  courier: string | null;

  @Column({ type: 'varchar', nullable: true })
  trackingNumber: string | null;

  // 결제 대기 주문이 이 시각을 넘기면 자동으로 취소되고 재고가 복구됩니다. 결제수단에 따라
  // 다시 잡힙니다(주문 직후: 결제 시작 대기, 카드: 결제창 유지시간, 가상계좌: 입금기한).
  // 수동 무통장입금 주문은 입금을 시스템이 확인할 수 없어 자동 취소 대상에서 뺍니다.
  @Column({ type: 'timestamp', nullable: true })
  paymentDueAt: Date | null;

  // 입금기한 리마인드 문자를 보냈는지 여부입니다. 5분마다 도는 크론이 매번 다시
  // 훑기 때문에, 이 값이 없으면 마감이 다가오는 동안 같은 주문에 리마인드가
  // 반복해서 발송됩니다.
  @Column({ type: 'timestamp', nullable: true })
  paymentReminderSentAt: Date | null;

  // 가상계좌 입금이 확인된 뒤 은행 측 오류로 입금이 취소되는 등, 결제를 다시 확인해야 하는
  // 동안 발송을 막는 "결제 보류" 표시입니다. 값이 있으면 배송 준비/송장 등록을 할 수 없고,
  // 토스에서 결제가 다시 확인되면 자동으로 풀립니다.
  @Column({ type: 'timestamp', nullable: true })
  paymentHoldAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  paymentHoldReason: string | null;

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
