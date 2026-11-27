import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Order } from '../../order/domain/order.entity';
import { PaymentMethod } from './payment-method.enum';
import { PaymentStatus } from './payment-status.enum';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';
import { PaymentCancellation } from './payment-cancellation.entity';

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

  // 지금까지 환불된 누적 금액입니다. 부분 환불이 가능해져, "환불됨" 여부만으로는 얼마가
  // 남았는지 알 수 없어 따로 둡니다. 환불 가능 금액 = amount - refundedAmount.
  @Column({ type: 'decimal', precision: 10, scale: 0, default: 0 })
  refundedAmount: number;

  @Column()
  depositorName: string;

  // 매출 집계가 이 컬럼으로 기간을 그룹핑/필터링하므로 인덱스를 둡니다.
  @Index()
  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date | null;

  // 마지막으로 환불된 시각입니다. 기간별 환불 통계 집계가 이 컬럼을 씁니다.
  @Index()
  @Column({ type: 'timestamp', nullable: true })
  refundedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundReason: string | null;

  // 자유 텍스트인 refundReason과 별개로, 환불 건수를 근본 원인별로 집계할 수 있도록
  // 분류값을 함께 남깁니다(주문 취소와 동일한 분류 체계를 씁니다).
  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  refundReasonCategory: CancellationReasonCategory | null;

  // 수동 무통장입금(BANK_TRANSFER) 환불 시 관리자가 실제로 돈을 보낸 계좌(자유 텍스트)입니다.
  // 토스 결제는 환불 내역(payment_cancellations)에 남습니다.
  @Column({ type: 'varchar', nullable: true })
  refundAccount: string | null;

  // 토스에 넘기는 주문 ID입니다. 결제 시도(결제수단 변경·재시도)마다 새로 발급해, 이미
  // 실패/만료된 시도의 ID를 다시 쓰지 않습니다. 웹훅/조회도 이 값으로 결제를 찾습니다.
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  providerOrderId: string | null;

  // 토스가 발급하는 결제 건 식별자입니다(최대 200자). 조회/취소 API에 필요합니다. 길이를
  // 바꾸면 TypeORM이 컬럼을 지우고 다시 만들어 기존 값이 사라지므로 기본 길이(255)를 유지합니다.
  @Column({ type: 'varchar', nullable: true })
  providerPaymentKey: string | null;

  // 마지막으로 확인한 토스 쪽 결제 상태(DONE, WAITING_FOR_DEPOSIT 등)입니다. 대사 크론이
  // 우리 상태와 어긋난 건을 찾는 데 씁니다.
  @Column({ type: 'varchar', length: 30, nullable: true })
  providerStatus: string | null;

  // 가상계좌 환불의 실제 입금 진행 상태(토스 virtualAccount.refundStatus)입니다. 환불 접수 후에
  // 고객 계좌 문제로 입금이 실패(FAILED)할 수 있어, 대사 때 갱신하고 실패하면 관리자에게 알립니다.
  @Column({ type: 'varchar', length: 20, nullable: true })
  providerRefundStatus: string | null;

  // 가상계좌 웹훅 검증값입니다. 승인 응답에만 들어있어 저장해두고, 응답 DTO에는 절대
  // 내보내지 않습니다.
  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  providerSecret?: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  virtualAccountBankCode: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  virtualAccountNumber: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  virtualAccountHolder: string | null;

  @Column({ type: 'timestamp', nullable: true })
  virtualAccountDueAt: Date | null;

  // 고객이 직접 환불을 "요청"한 시각입니다(관리자 승인 전 대기 상태). 발송 후에는
  // 하자/오배송 사유에 한해서만 요청할 수 있고, 관리자가 확인 후 승인하거나 반려합니다.
  @Column({ type: 'timestamp', nullable: true })
  refundRequestedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundRequestReason: string | null;

  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  refundRequestReasonCategory: CancellationReasonCategory | null;

  // 가상계좌 환불은 고객 계좌로 돌려보내야 해서, 환불 요청 시 받은 계좌를 승인 전까지만
  // 보관합니다. 환불이 끝나거나 반려되면 지웁니다.
  @Column({ type: 'varchar', length: 10, nullable: true })
  refundRequestBankCode: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  refundRequestAccountNumber: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  refundRequestAccountHolder: string | null;

  // 예전에는 반려하면 요청 필드를 지워버려 "반려됐었다"는 사실이 결제 화면에서 사라졌습니다.
  @Column({ type: 'timestamp', nullable: true })
  refundRequestRejectedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundRequestRejectNote: string | null;

  @OneToMany(() => PaymentCancellation, (cancellation) => cancellation.payment)
  cancellations?: PaymentCancellation[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
