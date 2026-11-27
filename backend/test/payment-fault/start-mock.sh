#!/usr/bin/env bash
# 가짜 나이스페이(4556)와 백엔드(3999)를 띄웁니다. 문자·메일은 실제로 나가지 않게 막습니다.
S="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p $S/.out
pkill -f "node dist/main.js"; sleep 1
pgrep -f mock-nicepay.js >/dev/null || (node $S/mock-nicepay.js > $S/.out/mock.log 2>&1 &)
cd "$S/../.."
(env -i PATH="$PATH" HOME="$HOME" NODE_ENV=development TRUST_PROXY=true PORT=3999 DB_HOST=127.0.0.1 DB_PORT=3317 DB_USER=root DB_PASSWORD=root DB_NAME=gumato REDIS_HOST=127.0.0.1 REDIS_PORT=6390 JWT_SECRET=local-test-secret-local-test-secret-1234 FRONTEND_URL=http://localhost:3001 ADMIN_EMAILS=admin@example.com ADMIN_ALERT_PHONES=010-0000-0000 ADMIN_BOOTSTRAP_TOKEN=boot-token-123 SOLAPI_API_KEY= SOLAPI_API_SECRET= SOLAPI_SENDER_PHONE= GMAIL_USER= GMAIL_APP_PASSWORD= NICEPAY_ENV=sandbox NICEPAY_CLIENT_ID=S2_mock NICEPAY_SECRET_KEY=mocksecret NICEPAY_API_BASE_URL=http://127.0.0.1:4556 NICEPAY_TIMEOUT_MS=3000 node dist/main.js >> $S/.out/app.log 2>&1 &)
for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:3999/api/health && break; sleep 1; done
curl -s -o /dev/null -w 'backend %{http_code}\n' http://localhost:3999/api/health
