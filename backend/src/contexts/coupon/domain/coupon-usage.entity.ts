import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Coupon } from './coupon.entity';

// 쿠폰의 "1인당 사용 횟수" 한도를 세기 위한 사용 이력입니다. 회원/비회원 주문 모두
// 연락처(recipientPhone)는 필수 입력값이라, 계정 유무와 상관없이 같은 방식으로
// "한 사람"을 식별할 수 있는 유일한 값이라 식별자로 씁니다.
@Entity('coupon_usages')
@Index(['coupon', 'identifier'])
export class CouponUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Coupon)
  @JoinColumn({ name: 'coupon_id' })
  coupon: Coupon;

  @Column()
  identifier: string;

  @CreateDateColumn()
  createdAt: Date;
}
