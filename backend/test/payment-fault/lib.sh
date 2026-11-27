#!/usr/bin/env bash
# 장애 점검 스크립트 공용 함수입니다.
S="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
B=http://localhost:3999
M=http://127.0.0.1:4556
J=$S/.out/cookies.txt
CID=S2_mock
SECRET=mocksecret
PHONE=010-0000-0000
PASS=${PASS:-0}; FAIL=${FAIL:-0}
STATE=$S/.out/state.env
mkdir -p "$S/.out"; touch "$STATE"

q() { docker exec gumato-migr-mysql mysql --default-character-set=utf8mb4 -uroot -proot gumato -N -e "$1" 2>/dev/null; }
check() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "  ✓ $1"; else FAIL=$((FAIL+1)); echo "  ✗ $1 (기대: $2, 실제: $3)"; fi
}
rip() { echo "10.$((RANDOM%250)).$((RANDOM%250)).$((RANDOM%250))"; }
api() { curl -s -b "$J" -c "$J" -H "X-Forwarded-For: $(rip)" -X "$1" "$B$2" -H 'Content-Type: application/json' ${3:+-d "$3"}; }
ctl() { curl -s -X POST $M/test/control -H 'Content-Type: application/json' -d "${1:-{\}}" >/dev/null; }
stat() { curl -s $M/test/stats | jq -r ".$1"; }
resetstats() { curl -s -X POST $M/test/reset-stats >/dev/null; }

setup() {
  rm -f "$J"
  api POST /api/auth/register '{"email":"admin@example.com","password":"Passw0rd!234","name":"관리자","agreedToTerms":true,"adminBootstrapToken":"boot-token-123"}' >/dev/null
  api POST /api/auth/login '{"email":"admin@example.com","password":"Passw0rd!234"}' >/dev/null
  P=$(api POST /api/admin/products '{"name":"장애점검 사과","description":"테스트","category":"과일","origin":"국내산","price":15000,"costPrice":9000,"stock":100}' | jq -r .id)
  echo "P=$P" > "$STATE"
}
load() { . "$STATE"; }

# 주문 생성 → "orderNumber orderId amount"
mkorder() {
  api POST /api/orders/guest "$(jq -nc --arg p "$P" --arg ph "$PHONE" '{items:[{productId:$p,quantity:1}],recipientName:"점검",recipientPhone:$ph,shippingAddress:"[06236] 서울 테스트",agreedToRefundPolicy:true}')" | jq -r '"\(.orderNumber) \(.id) \(.totalAmount)"'
}
# 결제 시작 → providerOrderId
init() {
  api POST /api/payments/guest "$(jq -nc --arg n "$1" --arg ph "$PHONE" --arg m "$2" '{orderNumber:$n,recipientPhone:$ph,method:$m}')" | jq -r '.checkout.orderId // .message'
}
# 결제창 인증 흉내: 가짜 나이스페이에 거래 등록
auth() { curl -s -X POST $M/test/auth -H 'Content-Type: application/json' -d "$(jq -nc --arg t "$1" --arg o "$2" --argjson a "$3" --arg m "${4:-card}" '{tid:$t,orderId:$o,amount:$a,method:$m}')" >/dev/null; }
# 결제창 결과(returnUrl) POST → 리다이렉트 주소의 쿼리
ret() {
  local tid=$1 orderId=$2 amount=$3 token="tok-$1"
  local sig; sig=$(printf '%s' "$token$CID$amount$SECRET" | shasum -a 256 | cut -d' ' -f1)
  curl -s -o /dev/null -w '%{redirect_url}' -H "X-Forwarded-For: $(rip)" -X POST $B/api/payments/nicepay/return \
    --data-urlencode "authResultCode=0000" --data-urlencode "authResultMsg=인증 성공" --data-urlencode "tid=$tid" \
    --data-urlencode "clientId=$CID" --data-urlencode "orderId=$orderId" --data-urlencode "amount=$amount" \
    --data-urlencode "authToken=$token" --data-urlencode "signature=$sig" | sed -E 's/.*\?//'
}
# 서명된 웹훅
wh() {
  local tid=$1 orderId=$2 amount=$3 status=$4 edi="2026-11-27T21:00:00.000+0900"
  local sig; sig=$(printf '%s' "$tid$amount$edi$SECRET" | shasum -a 256 | cut -d' ' -f1)
  curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/payments/nicepay/webhook -H 'Content-Type: application/json' \
    -d "$(jq -nc --arg t "$tid" --arg o "$orderId" --argjson a "$amount" --arg s "$status" --arg e "$edi" --arg g "$sig" '{resultCode:"0000",tid:$t,orderId:$o,amount:$a,status:$s,ediDate:$e,signature:$g}')"
}
pay_state() { q "select concat(o.status,' ',p.status) from orders o join payments p on p.order_id=o.id where o.id='$1'"; }
# 카드 결제를 끝까지 진행해 PAID 주문을 만듭니다 → "orderId tid providerOrderId amount"
paid_card() {
  read -r on oid amt <<< "$(mkorder)"
  local po; po=$(init "$on" CARD); local tid="T$(date +%s%N | tail -c 10)$RANDOM"
  auth "$tid" "$po" "$amt"; ret "$tid" "$po" "$amt" >/dev/null
  echo "$oid $tid $po $amt $on"
}
