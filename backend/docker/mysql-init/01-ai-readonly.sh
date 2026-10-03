#!/bin/bash
# AI 챗봇 전용 읽기 전용 DB 계정 + VIEW를 생성합니다.
# docker-entrypoint-initdb.d는 컨테이너 최초 생성(빈 데이터 볼륨) 시에만 자동 실행됩니다.
# 이미 데이터가 있는 기존 볼륨(운영 서버 등)에는 자동으로 적용되지 않으므로, 그 경우
# DEPLOYMENT.md의 안내대로 이 스크립트 내용을 서버에서 1회 수동 실행해야 합니다.
set -e

: "${AI_DB_PASSWORD:?AI_DB_PASSWORD 환경변수가 필요합니다}"

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" "${MYSQL_DATABASE}" <<-SQL
  CREATE VIEW product_chat_view AS
    SELECT id, name, description, category, origin, storageMethod, price, imageUrl
    FROM products
    WHERE isActive = true;

  CREATE USER IF NOT EXISTS 'gumato_ai_ro'@'%' IDENTIFIED BY '${AI_DB_PASSWORD}';
  GRANT SELECT ON ${MYSQL_DATABASE}.product_chat_view TO 'gumato_ai_ro'@'%';
  FLUSH PRIVILEGES;
SQL
