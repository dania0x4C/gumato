import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// product_chat_view(읽기전용 aiReadOnly 커넥션)는 쓰기가 불가능해서, 임베딩 벡터는
// 챗봇 전용 쓰기 가능 테이블(기본 커넥션)에 별도로 캐싱합니다. productId는 products.id를
// 가리키지만 FK는 걸지 않습니다 — 다른 컨텍스트 테이블을 참조하는 FK는 컨텍스트 간
// 결합을 만들어 격리 원칙에 어긋나고, 정합성은 재인덱싱 스크립트가 책임집니다.
@Entity('chat_product_embeddings')
export class ProductEmbedding {
  @PrimaryColumn()
  productId: string;

  @Column({ type: 'json' })
  embedding: number[];

  @UpdateDateColumn()
  updatedAt: Date;
}
