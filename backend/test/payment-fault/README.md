# 결제 장애 주입 점검

가짜 나이스페이 서버(`mock-nicepay.js`)를 띄우고, 실제 백엔드·MySQL·Redis를 대상으로 결제 장애 상황을 재현합니다. 단위 테스트는 응답을 흉내 낼 뿐이라, 서버가 죽거나 DB가 멈추는 상황은 이 점검으로만 확인할 수 있습니다.

## 준비 (한 번)

```bash
# 임시 DB·Redis. 데이터는 메모리에만 두고, 끝나면 컨테이너를 지웁니다.
docker run -d --name gumato-migr-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=gumato \
  -p 3317:3306 --tmpfs /var/lib/mysql:rw,size=1g mysql:8.4
docker run -d --name gumato-migr-redis -p 6390:6379 redis:7
cd backend && npm run build
```

## 실행

```bash
cd backend/test/payment-fault
./start-mock.sh          # 가짜 나이스페이(4556) + 백엔드(3999). 로컬의 다른 백엔드(dist/main.js)는 종료됩니다.
bash run.sh              # 1부: 즉시 확인되는 시나리오(약 1분)
bash run-cron.sh         # 2부: 5분 크론이 남은 건을 마무리하는지(최대 12분 대기)
```

다시 처음부터 돌리려면 DB를 비웁니다: `docker exec gumato-migr-mysql mysql -uroot -proot -e "DROP DATABASE gumato; CREATE DATABASE gumato;"`

- 문자·메일은 실제로 나가지 않게 막아 두었습니다(`start-mock.sh`에서 비움).
- 요청 횟수 제한을 피하려고 요청마다 다른 `X-Forwarded-For`를 붙입니다(`TRUST_PROXY=true`).
- MySQL `now()`는 UTC이고 앱은 KST로 저장하므로, 시각을 비교할 때는 `convert_tz`를 씁니다.

## 시나리오

| # | 상황 | 기대 |
|---|---|---|
| 1 | 정상 카드 결제 | 주문 PAID |
| 2 | 승인 응답 지연(타임아웃) | 조회로 확인해 PAID |
| 3 | 승인 응답 유실 + 조회 장애 | 대기로 남고 거래번호 보존 → 크론이 PAID |
| 4 | 같은 결제창 결과 10번 동시 | 승인 1번, 감사로그 1건 |
| 5 | 승인 응답과 웹훅 동시 | PAID 1번 |
| 6 | 승인 중 서버 kill -9 → 웹훅 | 재기동 후 웹훅으로 PAID |
| 7 | 승인 중 서버 kill -9, 웹훅 없음 | 크론이 PAID |
| 8 | 재결제 시도 | 이전 시도 승인 확인 → "이미 결제 완료" |
| 9 | 다른 주문의 인증 결과로 바꿔치기 | 승인 즉시 취소, 관리자 알림 |
| 10 | 같은 결제 5번 동시 환불 | 결제사 취소 1번 |
| 11 | 환불 응답 지연 | 주문 유지 + 결제 보류 → 크론이 환불 완료·주문 취소 |
| 12 | Redis 중단 | 결제·환불 정상(잠금·요청 제한 fail-open) |
| 13 | 결제 중 DB 15초 정지 | 재개 후 PAID |
| 14 | 가상계좌 발급·입금 | 기한 24시간 제한, 웹훅으로 PAID |
| 15 | 가상계좌 무효화 거절 후 취소 | 주문 유지, 이후 입금은 정상 결제 |
| 16 | 입금기한 만료 | 크론이 취소·재고 복구·계좌 무효화 |
| 17 | 재고 정합성 | 재고 = 초기 − 취소 안 된 주문 |

가짜 서버의 장애 설정은 `POST /test/control`로 바꿉니다: `approveDelayMs`, `approveDropResponse`, `lookupDown`, `cancelDelayMs`, `cancelUnknown`, `cancelReject`, `approveFail`.
