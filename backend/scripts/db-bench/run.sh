#!/bin/bash
# DB 튜닝 수치 재현용 벤치마크입니다(docs/db-tuning.md). 개발 DB와 별개인 일회용 MySQL
# 컨테이너(127.0.0.1:3307, tmpfs — 컨테이너를 지우면 데이터도 사라짐)를 띄워 합성 데이터
# (상품 5천, 주문 10만, 주문항목 25만, 감사로그 20만)를 넣고 측정합니다.
#   사용법: backend 디렉터리에서  bash scripts/db-bench/run.sh <label>  → results-<label>-before/after.json
#   정리:   docker rm -f gumato-perf-mysql
set -e
cd "$(dirname "$0")/../.."
LABEL="${1:-run}"
MYSQL="mysql -h127.0.0.1 -P3307 -uroot -proot gumato"

docker rm -f gumato-perf-mysql >/dev/null 2>&1 || true
docker run -d --name gumato-perf-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=gumato \
  -p 127.0.0.1:3307:3306 --tmpfs /var/lib/mysql:rw,size=4g mysql:8.4 --innodb-buffer-pool-size=1G >/dev/null
until $MYSQL -e 'SELECT 1' >/dev/null 2>&1; do sleep 2; done

TS_NODE_TRANSPILE_ONLY=1 npx ts-node -P tsconfig.json scripts/db-bench/sync-schema.ts   # 현재 엔티티 기준 스키마
$MYSQL < scripts/db-bench/seed.sql >/dev/null 2>&1
node scripts/db-bench/seed-emb.js
node scripts/db-bench/bench.js "${LABEL}-before"   # 현재 코드 기준(집계 테이블·감사로그 인덱스 없음)
$MYSQL < scripts/db-bench/experiment-sales-stats.sql >/dev/null 2>&1  # 보류한 안(집계 테이블, 감사로그 인덱스)을 비교용으로만 적용
node scripts/db-bench/bench.js "${LABEL}-after"
