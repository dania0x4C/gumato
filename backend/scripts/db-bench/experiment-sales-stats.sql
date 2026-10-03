-- 인기순 "집계 테이블" 안의 비교 측정용입니다(실제 코드에는 적용하지 않고 보류함 —
-- docs/db-tuning.md 3-1). bench.js의 product.popularity.new* 쿼리가 이 테이블을 읽습니다.
CREATE TABLE IF NOT EXISTS product_sales_stats (
  productId varchar(36) NOT NULL PRIMARY KEY,
  soldQuantity int NOT NULL,
  refreshedAt timestamp NOT NULL
);
DELETE FROM product_sales_stats;
INSERT INTO product_sales_stats (productId, soldQuantity, refreshedAt)
SELECT item.product_id, SUM(item.quantity), NOW()
FROM order_items item
INNER JOIN payments payment ON payment.order_id = item.order_id
WHERE payment.status = 'CONFIRMED' AND item.product_id IS NOT NULL
GROUP BY item.product_id;
-- 감사 로그 인덱스 안 비교용
CREATE INDEX IDX_admin_audit_logs_createdAt ON admin_audit_logs (createdAt);
