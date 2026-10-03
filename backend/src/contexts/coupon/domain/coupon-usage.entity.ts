import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Coupon } from './coupon.entity';
import { Order } from '../../order/domain/order.entity';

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

  // 어느 주문에서 쓴 쿠폰인지입니다. 이 연결이 없으면 주문이 취소돼도 어떤 사용 기록을
  // 되돌려야 하는지 알 수 없어, 취소 후 같은 쿠폰을 다시 쓰려 하면 "이미 사용한 쿠폰"으로
  // 막혔습니다. 주문 하나에 쿠폰은 하나라 1:1(UNIQUE)이고, 이 컬럼이 생기기 전 기록은 NULL입니다.
  @OneToOne(() => Order, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'order_id' })
  order: Order | null;

  @CreateDateColumn()
  createdAt: Date;
}
