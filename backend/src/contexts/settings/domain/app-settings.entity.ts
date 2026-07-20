import { Column, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// 배송비/무료배송기준/재고임계치는 환경변수가 아니라 이 테이블 한 행으로 관리합니다
// (관리자 화면에서 즉시 바꿀 수 있어야 해서 — 환경변수는 재배포해야 반영됨). 여러 값을
// 각자 테이블로 나누기엔 서로 관련된 "사이트 전역 설정"이라 한 행에 묶어두는 게
// 단순합니다. AppSettingsService.get()이 행이 없으면 기존 환경변수 기본값으로
// 자동 생성합니다.
@Entity('app_settings')
export class AppSettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'int' })
  shippingFee: number;

  @Column({ type: 'int' })
  freeShippingThreshold: number;

  @Column({ type: 'int' })
  lowStockThreshold: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
