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

// 상품명/설명 관련도 검색(MATCH ... AGAINST)에 쓰는 FULLTEXT 인덱스입니다.
// ngram 파서를 지정한 이유: 기본 FULLTEXT 파서는 공백으로 단어를 나누는데,
// 한글은 띄어쓰기 없이 붙여 검색하는 경우가 많아(예: "제주감귤") ngram(2글자 단위 분할)이
// 훨씬 잘 맞습니다.
@Entity('products')
@Index(['name', 'description'], { fulltext: true, parser: 'ngram' })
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

  // unsigned: 동시성 버그나 잘못된 조정으로 재고가 음수가 되는 것을 DB가 마지막으로 막습니다.
  @Column({ type: 'int', unsigned: true, default: 0 })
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
