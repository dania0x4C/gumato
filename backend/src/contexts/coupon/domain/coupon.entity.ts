import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { CouponDiscountType } from './coupon-discount-type.enum';

@Entity('coupons')
export class Coupon {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // 고객이 체크아웃 화면에서 직접 입력하는 값이라 대소문자 구분 없이 조회할 수 있도록
  // 서비스 레이어에서 항상 대문자로 정규화해 저장/조회합니다.
  @Index({ unique: true })
  @Column()
  code: string;

  @Column({ type: 'varchar', nullable: true })
  description: string | null;

  @Column({ type: 'enum', enum: CouponDiscountType })
  discountType: CouponDiscountType;

  // PERCENTAGE면 1~100 사이의 퍼센트, FIXED_AMOUNT면 원 단위 정액 할인입니다.
  @Column({ type: 'decimal', precision: 10, scale: 0 })
  discountValue: number;

  // PERCENTAGE 쿠폰의 최대 할인 한도(원). FIXED_AMOUNT에는 의미가 없어 null로 둡니다.
  @Column({ type: 'decimal', precision: 10, scale: 0, nullable: true })
  maxDiscountAmount: number | null;

  // 이 금액(상품 금액 합계, 배송비 제외) 이상 주문해야 쿠폰을 쓸 수 있습니다.
  @Column({ type: 'decimal', precision: 10, scale: 0, default: 0 })
  minOrderAmount: number;

  @Column({ type: 'timestamp', nullable: true })
  validFrom: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  validUntil: Date | null;

  // null이면 무제한입니다.
  @Column({ type: 'int', nullable: true })
  usageLimit: number | null;

  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
