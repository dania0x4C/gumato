import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProductOption } from './product-option.entity';

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ type: 'text' })
  description: string;

  @Column()
  category: string;

  // 농수산물 원산지 표시 의무(농수산물의 원산지 표시에 관한 법률) 대응 필드입니다.
  @Column({ type: 'varchar', nullable: true })
  origin: string | null;

  // 신선식품 표시 정보(전자상거래법상 상품 정보 제공 고시)로, 예: "냉장보관", "실온보관", "냉동보관"
  @Column({ type: 'varchar', nullable: true })
  storageMethod: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  price: number;

  @Column({ type: 'decimal', precision: 10, scale: 0 })
  costPrice: number;

  @Column({ type: 'int', default: 0 })
  stock: number;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  // 이름이 바뀌어 다시 등록된 동일 품목(예: "양파" 비활성화 후 "햇양파"로 재등록)을
  // 매출 집계에서 한 그룹으로 묶기 위한 필드입니다. null이면 자기 자신만의 그룹입니다.
  // 매출 집계 쿼리가 이 컬럼으로 IN 조회/그룹핑하므로 인덱스를 둡니다.
  @Index()
  @Column({ type: 'varchar', nullable: true })
  groupId: string | null;

  @OneToMany(() => ProductOption, (option) => option.product)
  options: ProductOption[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
