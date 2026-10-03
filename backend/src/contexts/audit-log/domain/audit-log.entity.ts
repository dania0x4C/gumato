import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// 상품/옵션 수정, 회원 권한 변경, 리뷰 강제 삭제, 결제 환불 등
// 주문 상태 이력(OrderStatusHistory)으로는 남지 않는 관리자 작업을 기록합니다.
@Entity('admin_audit_logs')
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  action: string;

  @Column()
  actorEmail: string;

  @Column({ type: 'varchar', nullable: true })
  targetId: string | null;

  @Column({ type: 'json', nullable: true })
  detail: Record<string, unknown> | null;

  // 계정 탈취 등 이상 접근을 조사할 때 "평소와 다른 곳에서의 접근"을 구분할 최소한의
  // 단서입니다. 요청 미들웨어(request-context.middleware.ts)가 채워둔 값을 그대로 씁니다.
  @Column({ type: 'varchar', nullable: true })
  ipAddress: string | null;

  @Column({ type: 'varchar', nullable: true })
  userAgent: string | null;

  // 감사 로그 목록은 항상 최신순(createdAt DESC) 페이지 조회이고 이 테이블은 지우지 않고 계속
  // 쌓이기만 해서, 인덱스가 없으면 조회마다 전체 정렬(filesort)이 일어납니다(20만 건 기준
  // 약 38ms → 인덱스 적용 후 1ms 미만, docs/db-tuning.md). 운영 DB(synchronize: false)에도
  // 같은 이름으로 수동 적용하므로 이름을 고정합니다.
  @Index('IDX_admin_audit_logs_createdAt')
  @CreateDateColumn()
  createdAt: Date;
}
