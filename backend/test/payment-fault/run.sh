#!/usr/bin/env bash
# 결제 장애 점검 1부: 즉시 확인 가능한 시나리오. 크론이 마무리해야 하는 건은 상태를 남겨두고
# 2부(run-nice-cron.sh)에서 확인합니다.
set -u
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
setup; load
CRON=$S/.out/cron.env; : > "$CRON"

echo "[1] 정상 카드 결제"
ctl '{}'
read -r oid tid po amt on <<< "$(paid_card)"
check "주문 PAID / 결제 CONFIRMED" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[2] 승인 응답 지연(타임아웃) → 조회로 확인"
ctl '{"approveDelayMs":4500}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T2$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
r=$(ret "$tid" "$po" "$amt")
check "타임아웃이어도 결과 페이지는 성공" "1" "$(echo "$r" | grep -vc error)"
check "주문 PAID(조회 결과 반영)" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[3] 승인 응답 유실 + 조회도 장애 → 결제 대기로 남고 거래번호 보존(크론이 마무리)"
ctl '{"approveDropResponse":true,"lookupDown":true}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T3$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
r=$(ret "$tid" "$po" "$amt")
check "고객에게 '확인 중' 안내" "1" "$(printf '%b' "$(echo "$r" | sed 's/+/ /g; s/%/\\x/g')" | grep -c '확인하고 있습니다')"
check "결제 대기 + 거래번호 저장" "PENDING_PAYMENT PENDING $tid" "$(pay_state "$oid") $(q "select providerPaymentKey from payments where order_id='$oid'")"
echo "C3_OID=$oid" >> "$CRON"
ctl '{}'

echo "[4] 같은 결제창 결과가 동시에 10번 도착(새로고침·중복 전송)"
resetstats
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T4$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
for i in $(seq 1 10); do ret "$tid" "$po" "$amt" > "$S/.out/r4-$i.txt" & done; wait
check "결제사 승인은 정확히 1번" "1" "$(stat approveSuccess)"
check "주문 PAID" "PAID CONFIRMED" "$(pay_state "$oid")"
check "결제완료 감사로그 1건" "1" "$(q "select count(*) from admin_audit_logs where action='payment.confirm' and targetId=(select id from payments where order_id='$oid')")"

echo "[5] 승인 응답과 웹훅이 동시에 도착"
ctl '{"approveDelayMs":800}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T5$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
ret "$tid" "$po" "$amt" > /dev/null &
sleep 0.5; wh "$tid" "$po" "$amt" paid > /dev/null &
sleep 0.4; wh "$tid" "$po" "$amt" paid > /dev/null &
wait; ctl '{}'
check "주문 PAID" "PAID CONFIRMED" "$(pay_state "$oid")"
check "결제완료 감사로그 1건" "1" "$(q "select count(*) from admin_audit_logs where action='payment.confirm' and targetId=(select id from payments where order_id='$oid')")"

echo "[6] 승인 중 서버 강제 종료(kill -9) → 재기동 후 웹훅으로 복구"
ctl '{"approveDelayMs":3000}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T6$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
ret "$tid" "$po" "$amt" > /dev/null &
sleep 1.2; pkill -9 -f "node dist/main.js"; wait 2>/dev/null; ctl '{}'
$S/start-mock.sh > /dev/null
check "재기동 직후: 결제사는 승인됐는데 우리는 대기(거래번호는 저장됨)" "PENDING_PAYMENT PENDING $tid" "$(pay_state "$oid") $(q "select providerPaymentKey from payments where order_id='$oid'")"
check "웹훅 200" "200" "$(wh "$tid" "$po" "$amt" paid)"
check "웹훅으로 PAID 복구" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[7] 승인 중 서버 강제 종료 → 웹훅 없이 크론만으로 복구(2부에서 확인)"
ctl '{"approveDelayMs":3000}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T7$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
ret "$tid" "$po" "$amt" > /dev/null &
sleep 1.2; pkill -9 -f "node dist/main.js"; wait 2>/dev/null; ctl '{}'
$S/start-mock.sh > /dev/null
echo "C7_OID=$oid" >> "$CRON"

echo "[8] 재결제 시도 시 이전 시도의 승인 여부를 먼저 확인"
ctl '{"approveDropResponse":true,"lookupDown":true}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T8$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
ret "$tid" "$po" "$amt" > /dev/null; ctl '{}'
m=$(init "$on" CARD)
check "다시 결제하려 하면 '이미 결제 완료' 안내" "이미 결제가 완료된 주문입니다." "$m"
check "주문 PAID" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[9] 다른 주문의 인증 결과로 바꿔치기 → 승인 즉시 취소"
read -r onA oidA amtA <<< "$(mkorder)"; poA=$(init "$onA" CARD)
read -r onB oidB amtB <<< "$(mkorder)"; poB=$(init "$onB" CARD)
tid="T9$RANDOM$RANDOM"; auth "$tid" "$poA" "$amtA"
r=$(ret "$tid" "$poB" "$amtB")
check "B 주문 결과는 실패" "1" "$(echo "$r" | grep -c error)"
check "결제사 거래는 자동 취소됨" "cancelled" "$(curl -s $M/v1/payments/$tid | jq -r .status)"
check "B 주문은 대기, 거래번호 비움" "PENDING_PAYMENT PENDING NULL" "$(pay_state "$oidB") $(q "select ifnull(providerPaymentKey,'NULL') from payments where order_id='$oidB'")"

echo "[10] 같은 결제를 동시에 5번 전액 환불"
read -r oid tid po amt on <<< "$(paid_card)"; resetstats
pid=$(q "select id from payments where order_id='$oid'")
for i in $(seq 1 5); do api PATCH "/api/admin/payments/$pid/refund" '{"reason":"동시 환불 점검","reasonCategory":"OTHER"}' > "$S/.out/r10-$i.txt" & done; wait
check "결제사 취소는 정확히 1번" "1" "$(stat cancelSuccess)"
check "환불 완료 내역 1건" "1" "$(q "select count(*) from payment_cancellations where payment_id='$pid' and status='DONE'")"
check "결제 REFUNDED, 환불액 = 결제액" "REFUNDED $amt" "$(q "select concat(status,' ',refundedAmount) from payments where id='$pid'")"

echo "[11] 환불 응답 지연(타임아웃) → 결과 확인 중으로 남김(크론이 마무리)"
read -r oid tid po amt on <<< "$(paid_card)"
pid=$(q "select id from payments where order_id='$oid'")
ctl '{"cancelDelayMs":4500}'
api PATCH "/api/admin/payments/$pid/refund" '{"reason":"타임아웃 점검","reasonCategory":"OTHER"}' > /dev/null; ctl '{}'
check "환불 요청은 REQUESTED로 남음" "REQUESTED" "$(q "select status from payment_cancellations where payment_id='$pid'")"
check "결제사에서는 실제로 취소됨" "cancelled" "$(curl -s $M/v1/payments/$tid | jq -r .status)"
again=$(api PATCH "/api/admin/payments/$pid/refund" '{"reason":"재시도","reasonCategory":"OTHER"}' | jq -r .message)
check "확인 중에는 중복 환불을 막음" "1" "$(echo "$again" | grep -c '확인하고 있습니다')"
echo "C11_OID=$oid" >> "$CRON"; echo "C11_PID=$pid" >> "$CRON"

echo "[12] Redis 중단 중 결제·환불"
docker stop gumato-migr-redis > /dev/null
read -r oid tid po amt on <<< "$(paid_card)"
check "Redis 없이도 결제 PAID" "PAID CONFIRMED" "$(pay_state "$oid")"
pid=$(q "select id from payments where order_id='$oid'")
check "Redis 없이도 환불" "REFUNDED" "$(api PATCH "/api/admin/payments/$pid/refund" '{"reason":"redis 점검","reasonCategory":"OTHER"}' | jq -r .status)"
docker start gumato-migr-redis > /dev/null

echo "[13] 결제 중 DB 일시 정지(15초) → 재개 후 정상 반영"
ctl '{"approveDelayMs":1500}'
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" CARD); tid="T13$RANDOM$RANDOM"; auth "$tid" "$po" "$amt"
ret "$tid" "$po" "$amt" > "$S/.out/r13.txt" &
sleep 0.8; docker pause gumato-migr-mysql > /dev/null; sleep 15; docker unpause gumato-migr-mysql > /dev/null; wait; ctl '{}'
check "DB 재개 후 주문 PAID" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[14] 가상계좌 입금 → 웹훅으로 결제완료, 기한은 우리 기한(24h)으로 제한"
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" VIRTUAL_ACCOUNT); tid="V14$RANDOM$RANDOM"; auth "$tid" "$po" "$amt" vbank
ret "$tid" "$po" "$amt" > /dev/null
check "계좌 발급(입금 대기)" "PENDING_PAYMENT PENDING WAITING_FOR_DEPOSIT" "$(pay_state "$oid") $(q "select providerStatus from payments where order_id='$oid'")"
check "입금기한이 25시간 이내(결제사는 7일로 발급)" "1" "$(q "select virtualAccountDueAt < convert_tz(now(),'+00:00','+09:00') + interval 25 hour from payments where order_id='$oid'")"
curl -s -X POST $M/test/deposit/$tid > /dev/null
check "입금 웹훅 200" "200" "$(wh "$tid" "$po" "$amt" paid)"
check "입금 확인 → PAID" "PAID CONFIRMED" "$(pay_state "$oid")"

echo "[15] 가상계좌 무효화가 거절된 채 주문 취소 → 뒤늦은 입금 → 환불 요청 상태"
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" VIRTUAL_ACCOUNT); tid="V15$RANDOM$RANDOM"; auth "$tid" "$po" "$amt" vbank
ret "$tid" "$po" "$amt" > /dev/null
ctl '{"cancelReject":true}'
cr=$(api POST /api/orders/guest/cancel "$(jq -nc --arg n "$on" --arg ph "$PHONE" '{orderNumber:$n,recipientPhone:$ph,reason:"취소 점검"}')")
ctl '{}'
echo "    취소 응답: $(echo "$cr" | jq -c '{status, message}')"
echo "    취소 후 상태: $(pay_state "$oid")"
curl -s -X POST $M/test/deposit/$tid > /dev/null
wh "$tid" "$po" "$amt" paid > /dev/null
echo "    입금 후 상태: $(pay_state "$oid"), 환불요청: $(q "select ifnull(refundRequestReason,'없음') from payments where order_id='$oid'")"
echo "C15_OID=$oid" >> "$CRON"

echo "[16] 입금기한 지난 가상계좌 → 크론이 취소·재고 복구·계좌 무효화(2부에서 확인)"
read -r on oid amt <<< "$(mkorder)"; po=$(init "$on" VIRTUAL_ACCOUNT); tid="V16$RANDOM$RANDOM"; auth "$tid" "$po" "$amt" vbank
ret "$tid" "$po" "$amt" > /dev/null
q "update orders set paymentDueAt = now() - interval 1 minute where id='$oid'"
echo "C16_OID=$oid" >> "$CRON"; echo "C16_TID=$tid" >> "$CRON"

echo "[17] 재고 정합성"
active=$(q "select count(*) from orders where status <> 'CANCELED'")
check "재고 = 100 - 취소 안 된 주문 수" "$((100 - active))" "$(q "select stock from products where id='$P'")"

echo
echo "1부 결과: 통과 $PASS / 실패 $FAIL"
