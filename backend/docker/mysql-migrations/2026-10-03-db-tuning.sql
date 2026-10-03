-- DB 튜닝(2026-10-03) 운영 DB 반영용 스크립트입니다. 근거/수치는 docs/db-tuning.md 참고.
--
-- 운영 백엔드는 synchronize: false라 엔티티에 추가한 테이블/인덱스가 운영 DB에 자동으로
-- 생기지 않습니다. 새 버전 백엔드를 배포하기 "전에" 아래처럼 1회 실행하세요. 여러 번
-- 실행해도 안전합니다(이미 있으면 건너뜀). 로컬 개발 DB는 synchronize로 자동 반영되므로
-- 실행할 필요가 없습니다.
--
--   docker exec -i gumato-mysql sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" gumato' \
--     < backend/docker/mysql-migrations/2026-10-03-db-tuning.sql

-- 1) 인기순 정렬용 판매 수량 집계 테이블(ProductSalesStat 엔티티와 동일한 정의).
--    내용은 백엔드가 기동 직후와 10분마다 채우므로 여기서는 빈 테이블만 만듭니다.
CREATE TABLE IF NOT EXISTS product_sales_stats (
  productId varchar(36) NOT NULL,
  soldQuantity int NOT NULL,
  refreshedAt timestamp NOT NULL,
  PRIMARY KEY (productId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2) 감사 로그 최신순 조회용 인덱스(AdminAuditLog 엔티티의 @Index 이름과 동일해야
--    synchronize 환경과 충돌하지 않습니다). MySQL 8.4는 CREATE INDEX IF NOT EXISTS를
--    지원하지 않아 information_schema로 존재 여부를 확인한 뒤 실행합니다.
SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'admin_audit_logs'
    AND index_name = 'IDX_admin_audit_logs_createdAt'
);
SET @ddl := IF(@idx_exists = 0,
  'CREATE INDEX IDX_admin_audit_logs_createdAt ON admin_audit_logs (createdAt)',
  'SELECT ''IDX_admin_audit_logs_createdAt already exists''');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
