import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Product } from '../../product/domain/product.entity';
import { User } from '../../user/domain/user.entity';

@Entity('reviews')
@Unique(['product', 'user'])
export class Review {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Product, { eager: true })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @ManyToOne(() => User, { eager: true })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int' })
  rating: number;

  @Column({ type: 'text' })
  content: string;

  // 신선식품 특성상 실물 사진이 구매 결정에 큰 영향을 주는데, 텍스트 리뷰만 지원해
  // 그 신호를 남길 방법이 없었습니다. presigned URL로 S3에 직접 올린 후의
  // 최종 URL만 저장합니다(바이너리는 백엔드를 거치지 않음).
  @Column({ type: 'json', nullable: true })
  imageUrls: string[] | null;

  @CreateDateColumn()
  createdAt: Date;

  // 재구매 후 리뷰 재작성 허용 여부를 판단할 때, "마지막으로 리뷰를 쓴 시점" 기준이
  // 필요합니다. createdAt은 최초 작성일에서 바뀌지 않으므로 별도 컬럼이 필요합니다.
  @UpdateDateColumn()
  updatedAt: Date;
}
