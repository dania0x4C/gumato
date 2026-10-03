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
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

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

  // 자유 텍스트인 refundReason과 별개로, 환불 건수를 근본 원인별로 집계할 수 있도록
  // 분류값을 함께 남깁니다(주문 취소와 동일한 분류 체계를 씁니다).
  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  refundReasonCategory: CancellationReasonCategory | null;

  // 무통장입금 환불 시 실제로 돈을 돌려보낸 계좌입니다. 지금까지는 이 정보를 시스템에
  // 남길 곳이 없어, 관리자가 환불 버튼을 누르는 순간 고객에게 별도로 계좌를 물어봐야
  // 했고 그 정보는 메모장/메신저 등 시스템 밖에 흩어졌습니다. 카드 결제는 PG가 결제한
  // 카드로 자동 환불하므로 계좌가 필요 없어 null로 남습니다.
  @Column({ type: 'varchar', nullable: true })
  refundAccount: string | null;

  // PG(토스페이먼츠 등)가 발급하는 결제 건 식별자. 환불(결제취소) API 호출 시 필요해
  // 승인 성공 시점에 저장해둡니다. 무통장입금처럼 PG를 거치지 않는 결제수단은 null입니다.
  @Column({ type: 'varchar', nullable: true })
  providerPaymentKey: string | null;

  // 고객이 직접 환불을 "요청"한 시각입니다(관리자 승인 전 대기 상태). 발송 후에는
  // 하자/오배송 사유에 한해서만 요청할 수 있고, 관리자가 확인 후 기존 refund()로
  // 승인하거나 rejectRefundRequest()로 반려합니다. 세 필드 모두 null이면 대기 중인
  // 요청이 없는 상태입니다.
  @Column({ type: 'timestamp', nullable: true })
  refundRequestedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundRequestReason: string | null;

  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  refundRequestReasonCategory: CancellationReasonCategory | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
