#!/usr/bin/env bash
# 결제 장애 점검 2부: 5분 크론이 남은 건을 마무리하는지 확인합니다(최대 12분 대기).
set -u
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
load; . $S/.out/cron.env
done_all() {
  [ "$(pay_state "$C3_OID")" = "PAID CONFIRMED" ] && [ "$(pay_state "$C7_OID")" = "PAID CONFIRMED" ] \
  && [ "$(q "select status from payment_cancellations where payment_id='$C11_PID'")" = DONE ] \
  && [ "$(q "select status from orders where id='$C11_OID'")" = CANCELED ] \
  && [ "$(q "select status from orders where id='$C16_OID'")" = CANCELED ]
}
start=$(date +%s)
while ! done_all && [ $(( $(date +%s) - start )) -lt 720 ]; do sleep 15; done
echo "대기 $(( $(date +%s) - start ))초"
echo "[3] 승인 응답 유실 + 조회 장애 → 크론이 PAID로"
check "주문 PAID" "PAID CONFIRMED" "$(pay_state "$C3_OID")"
echo "[7] 서버 강제 종료 → 웹훅 없이 크론만으로 PAID"
check "주문 PAID" "PAID CONFIRMED" "$(pay_state "$C7_OID")"
echo "[11] 환불 결과 불명 → 크론이 완료 처리하고 발송 전 주문 취소"
check "환불 내역 DONE(거래번호 기록)" "DONE 1" "$(q "select concat(status,' ',providerTransactionKey is not null) from payment_cancellations where payment_id='$C11_PID'")"
check "결제 REFUNDED, 주문 CANCELED" "CANCELED REFUNDED" "$(pay_state "$C11_OID")"
echo "[16] 입금기한 만료 가상계좌 → 크론이 취소·계좌 무효화"
check "주문·결제 취소" "CANCELED CANCELED" "$(pay_state "$C16_OID")"
check "결제사 쪽 가상계좌도 취소" "cancelled" "$(curl -s $M/v1/payments/$C16_TID | jq -r .status)"
echo "[17] 재고 정합성(최종)"
active=$(q "select count(*) from orders where status <> 'CANCELED'")
check "재고 = 100 - 취소 안 된 주문 수" "$((100 - active))" "$(q "select stock from products where id='$P'")"
echo "[18] 크론 생존 확인 엔드포인트"
check "/api/health/payments 200" "200" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/health/payments)"
echo
echo "2부 결과: 통과 $PASS / 실패 $FAIL"
