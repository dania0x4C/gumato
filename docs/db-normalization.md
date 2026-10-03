# DB 정규화 점검 (2026-10-03)

엔티티 20개(테이블 19 + 뷰 1)를 1NF·2NF·3NF 기준으로 점검했습니다. 결론부터 말하면 **핵심 테이블은 3NF를 만족**하고, 기준에서 벗어난 곳은 대부분 **의도한 비정규화**(주문 시점 스냅샷, 동시성용 카운터, 감사 기록)입니다. 실제 버그로 이어지던 곳은 아래 "개선 후보" 1번(쿠폰 사용 ↔ 주문 연결) 하나였고, **이번에 해결했습니다.** 나머지는 현재 규모(상품 약 10개)에서는 바꾸지 않는 편이 낫다고 판단했습니다.

> 운영 DB는 synchronize가 꺼져 있어 컬럼 변경마다 운영에 직접 SQL을 적용해야 합니다. 그래서 실제 문제를 일으키는 1번만 스키마를 바꿨고, 나머지는 기록만 남깁니다.

## 1. 단계별 판정

| 기준 | 판정 | 근거 |
|---|---|---|
| 1NF (원자값, 반복 그룹 없음) | 대체로 만족 | 예외: `reviews.imageUrls`(JSON 배열, 최대 3장), `orders.shippingAddress`("[우편번호] 기본주소 상세주소"를 한 문자열로 저장). 둘 다 항상 통째로 읽고 쓰며 부분 검색을 하지 않아 실제 문제는 없음 |
| 2NF (부분 함수 종속 없음) | 만족 | 모든 테이블이 단일 대리키(uuid) PK. 복합 유니크(`reviews`·`wishlist_items`의 (product, user))의 나머지 컬럼도 키 전체에 종속 |
| 3NF (이행 종속 없음) | 의도적 예외 외 만족 | 아래 2절의 예외는 "값이 바뀌면 안 되는 기록"이거나 "동시성 제어용"이라 정규화하면 오히려 틀린 결과가 나옴 |

## 2. 의도한 비정규화 (유지)

| 위치 | 중복 내용 | 유지 이유 |
|---|---|---|
| `order_items.productName/optionName/unitPrice/unitCostPrice` | 상품·옵션 테이블 값 복사 | 주문 **당시** 가격·이름이 필요함. 상품 가격이 바뀌어도 과거 주문·환불·매출 마진은 그대로여야 함 (상품 가격 변경 이력은 `product_price_history`에 별도 기록) |
| `orders.itemsAmount/totalAmount`, `payments.amount` | 주문 항목 합계·결제 금액에서 계산 가능 | 결제 금액은 확정 후 바뀌면 안 되는 금융 기록. 매번 다시 계산하면 배송비·쿠폰 정책이 바뀐 뒤 과거 금액이 달라짐 |
| `coupons.usedCount` | `coupon_usages` 행 수로 계산 가능 | 비관적 락 안에서 `usedCount < usageLimit`을 한 번에 검사·증가해 선착순 초과 발급을 막기 위한 카운터 |
| `*.actorEmail`, `order_status_histories.changedByEmail` | users FK 대신 이메일 문자열 | 감사 기록은 계정이 삭제되거나 이메일이 바뀌어도 "그때 누가 했는지"가 남아야 함 |
| `order_items`·`stock_movements`·`restock_subscriptions`의 (product_id, product_option_id) | 옵션이 있으면 product_id는 옵션에서 유도 가능 | 옵션 없는 상품도 같은 테이블에 담기 위해 product_id를 항상 채움. 대신 둘이 어긋나지 않도록 서비스 코드에서 옵션 → 상품 관계를 검증 |

## 3. 개선 후보 (우선순위 순)

### 1) 쿠폰 사용 기록이 주문과 연결되어 있지 않음 — ✅ 해결
- **현상**: `orders.couponCode`는 문자열이고, `coupon_usages`에는 `coupon_id`·`identifier`(회원 ID 또는 연락처)만 있고 **어느 주문에서 썼는지(order_id)가 없습니다.**
- **실제 영향**: 주문을 취소해도 쿠폰 사용 횟수(`usedCount`, 1인당 사용 횟수)가 **되돌아가지 않습니다.** 취소·자동취소(입금기한 초과) 후 같은 쿠폰을 다시 쓰려 하면 "이미 사용한 쿠폰"으로 막힙니다. 코드에도 복구 로직이 없음을 확인했습니다(`order.service.ts`의 `restoreStock`은 재고만 복구).
- **개선안**: `coupon_usages.order_id`(FK, UNIQUE) 추가 → 주문 취소 트랜잭션에서 해당 사용 기록 삭제 + `usedCount` 감소. `orders.couponCode`는 표시용 스냅샷으로 유지.
- **대안 비교**: (a) 취소 시 identifier로 가장 최근 사용 1건 삭제 — 같은 사람이 여러 주문에 쓴 경우 엉뚱한 기록을 지울 수 있음. (b) 정책상 "취소해도 쿠폰은 소멸" — 그렇다면 결제 화면에 고지가 필요. 데이터 정합성 측면에서 FK 방식이 가장 단순하고 정확함.
- **적용한 해결**:
  - `coupon_usages.order_id` 추가(orders FK, UNIQUE, 주문 삭제 시 SET NULL)
  - 주문 생성 트랜잭션에서 주문 저장 직후 사용 기록에 주문을 연결(`CouponService.linkUsageToOrder`)
  - 주문 취소(고객 취소·관리자 취소·입금기한 자동취소·환불 모두 같은 `transitionStatus`를 거침) 트랜잭션에서 사용 기록 삭제 + `usedCount` 1 감소(`CouponService.releaseUsageForOrder`). 쿠폰 행 비관적 락으로 동시 사용과 순서를 맞추고, 0 아래로는 내리지 않음
  - 이 컬럼 도입 전 기록은 order_id가 NULL이라 되돌리지 않음(어느 주문 것인지 알 수 없으므로 추정해서 지우지 않음)
- **검증(로컬 실제 API)**: 1인당 1회 쿠폰으로 주문 → 같은 연락처 재사용 시 "1인당 사용 한도 초과"(400) → 관리자 취소 → `usedCount` 1→0, 사용 기록 1→0 → 같은 쿠폰으로 재주문 성공(할인 1,000원 적용). 단위 테스트 4건 추가.
- **운영 반영 SQL**(배포 전 실행):
  ```sql
  ALTER TABLE `coupon_usages` ADD `order_id` varchar(36) NULL;
  ALTER TABLE `coupon_usages` ADD UNIQUE INDEX `IDX_f017af60a02209a6b045f673ca` (`order_id`);
  CREATE UNIQUE INDEX `REL_f017af60a02209a6b045f673ca` ON `coupon_usages` (`order_id`);
  ALTER TABLE `coupon_usages` ADD CONSTRAINT `FK_f017af60a02209a6b045f673ca1` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION;
  ```
  (UNIQUE 인덱스가 두 개인 건 TypeORM의 1:1 관계 생성 방식 그대로입니다. 엔티티와 운영 스키마를 정확히 일치시키려고 생성된 SQL을 손대지 않았습니다.)

### 2) 옵션 있는 상품의 `products.stock`이 의미 없는 값으로 남음 — 선택
- 옵션이 있으면 재고는 `product_options.stock`만 쓰고 `products.stock`은 쓰지 않습니다(`order.service.ts`가 `option ?? product`로 재고 보유자를 고름). 같은 사실(재고)이 두 곳에 있을 수 있어 관리자 화면에서 혼동 여지가 있습니다.
- 지금은 관리자 화면이 옵션 상품의 상품 재고를 따로 노출하지 않아 실제 문제는 없음 → 유지. 옵션 상품이 늘면 "옵션 상품은 products.stock = 옵션 합계로 표시" 같은 규칙을 정하는 정도면 충분.

### 3) 참조 무결성(FK)이 없는 참조 컬럼 — 선택
- `stock_movements.orderId`(varchar), `chat_product_embeddings.productId`가 FK 없이 ID 문자열만 저장합니다.
- 상품·주문을 물리 삭제하지 않고 비활성화하는 구조라 고아 행이 생길 일이 거의 없음 → 유지. 상품 물리 삭제 기능을 만들게 되면 그때 FK 추가.

### 4) `products.category` 자유 문자열 — 보류
- 카테고리가 별도 테이블 없이 문자열이라 오타("과일"/"과일 ")로 카테고리가 갈라질 수 있습니다.
- 상품 약 10개·카테고리 2~3개 규모에서는 관리자가 직접 확인 가능 → 보류. 카테고리가 늘거나 정렬 순서·노출 여부 같은 속성이 필요해지면 `categories` 테이블로 분리.

### 5) `orders.shippingAddress` 합성 문자열 — 보류
- 우편번호를 따로 집계·검색할 일이 없어 1NF 예외로 둡니다. 택배사 연동(송장 일괄 출력)처럼 우편번호를 분리해야 하는 시점에 `zonecode`/`baseAddress`/`detailAddress`로 분리.

## 4. 면접용 요약

"핵심 테이블은 대리키 기반으로 3NF까지 맞췄고, 주문 항목 가격·결제 금액·감사 기록처럼 **시간이 지나도 바뀌면 안 되는 값**은 일부러 비정규화해 스냅샷으로 저장했습니다. 점검 중에 쿠폰 사용 기록이 주문과 연결되지 않아 **주문 취소 시 쿠폰 사용 횟수가 복구되지 않는 정합성 문제**를 찾았고, `coupon_usages.order_id` FK를 추가해 취소 트랜잭션에서 사용 기록을 정확히 되돌리도록 고쳤습니다. 나머지(카테고리 테이블 분리 등)는 현재 데이터 규모에서는 얻는 것보다 운영 DB 변경 비용이 커서 보류했습니다."
