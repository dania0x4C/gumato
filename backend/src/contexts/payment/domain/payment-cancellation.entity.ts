import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Payment } from './payment.entity';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

export enum PaymentCancellationStatus {
  // 토스에 요청을 보냈지만 결과를 아직 모르는 상태입니다(타임아웃 등). 대사 크론이 같은
  // 멱등키로 다시 확인합니다.
  REQUESTED = 'REQUESTED',
  DONE = 'DONE',
  FAILED = 'FAILED',
}

// 환불 1건 = 1행입니다. 부분 환불이 여러 번 일어날 수 있고, 토스 호출 결과를 모르는
// 상태에서도 "무엇을 요청했는지"가 남아 있어야 같은 멱등키로 안전하게 재시도할 수 있습니다.
@Entity('payment_cancellations')
export class PaymentCancellation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Payment, (payment) => payment.cancellations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  amount: number;

  @Column({ type: 'varchar', length: 200 })
  reason: string;

  @Column({ type: 'enum', enum: CancellationReasonCategory, nullable: true })
  reasonCategory: CancellationReasonCategory | null;

  @Index()
  @Column({
    type: 'enum',
    enum: PaymentCancellationStatus,
    default: PaymentCancellationStatus.REQUESTED,
  })
  status: PaymentCancellationStatus;

  // 토스 Idempotency-Key로 그대로 씁니다. 재시도해도 토스가 한 번만 환불합니다.
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  idempotencyKey: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  providerTransactionKey: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  failureCode: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  failureMessage: string | null;

  // 가상계좌 환불계좌입니다. 재시도 시 같은 요청을 다시 보내야 해서 처리 중에만 원문을
  // 보관하고, 끝나면(DONE/FAILED) 지우고 마스킹된 값만 남깁니다.
  @Column({ type: 'json', nullable: true, select: false })
  // bank는 예전(토스 연동 시절) 형식으로 저장된 행을 위한 필드입니다.
  refundReceiveAccount?: {
    bankCode?: string;
    bank?: string;
    accountNumber: string;
    holderName: string;
  } | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  refundAccountMasked: string | null;

  // 'system'(자동 처리), 'customer'(고객 본인 취소), 관리자 이메일 중 하나입니다.
  @Column({ type: 'varchar', nullable: true })
  actorEmail: string | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
