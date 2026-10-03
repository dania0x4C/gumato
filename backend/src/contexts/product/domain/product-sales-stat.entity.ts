import { Column, Entity, PrimaryColumn } from 'typeorm';

// 인기순 정렬용 상품별 누적 판매 수량 집계 테이블입니다(ProductSalesStatsService가 주기적으로
// 재계산). 인기순 조회 때마다 order_items 전체를 상품별로 집계하던 상관 서브쿼리가 주문이
// 쌓일수록 느려지는 문제(상품 5천·주문항목 25만 건 기준 약 920ms)를 없애기 위해 미리
// 계산해 둡니다 — 근거와 수치는 docs/db-tuning.md 참고. productId는 products.id를
// 가리키지만, 통째로 지웠다 다시 채우는 캐시성 테이블이라 FK는 걸지 않습니다.
@Entity('product_sales_stats')
export class ProductSalesStat {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  productId: string;

  @Column({ type: 'int' })
  soldQuantity: number;

  @Column({ type: 'timestamp' })
  refreshedAt: Date;
}
