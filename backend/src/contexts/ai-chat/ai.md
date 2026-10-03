# 규마토 AI 상담 챗봇 — 설계·검증 기록

`feature/ai-chat` 브랜치에서 만든 상품/FAQ 상담 챗봇의 설계 결정과 검증 결과를 정리한 문서입니다.
main에는 아직 머지되지 않았고, 로컬에서만 실행 확인했습니다.

## 기술 스택

| 영역 | 기술 | 용도 |
|---|---|---|
| LLM | Anthropic Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) | 답변 생성. 가장 저렴한 소형 모델을 의도적으로 선택 — 품질은 모델 크기가 아니라 검색/프롬프트로 확보한다는 원칙 |
| LLM 통신 | 원시 `fetch()` (SDK 미사용) | Messages API 직접 호출(`/v1/messages`), 스트리밍은 `stream: true` + SSE 파싱 |
| 임베딩 | `@xenova/transformers` 2.17 + `Xenova/paraphrase-multilingual-MiniLM-L12-v2` | 로컬 온디바이스 임베딩, 384차원, 다국어(한국어 포함) 지원, 외부 API 비용 없음 |
| 검색 | MySQL FULLTEXT(ngram parser) + `LOCATE` + 코사인 유사도(브루트포스) | 하이브리드 검색 3채널 |
| 결합 알고리즘 | Reciprocal Rank Fusion(RRF, k=60) | 3채널 순위 결합 |
| DB | MySQL 8.4, TypeORM 0.3, 이중 커넥션(`default` 쓰기용 + `aiReadOnly` 읽기전용) | 최소권한 데이터 접근 통제 |
| 캐시/카운터 | Redis(ioredis) | 일일 호출 한도 카운터(fail-closed) |
| 실시간 응답 | Server-Sent Events(SSE), Express `Response` 직접 제어 | 토큰 단위 스트리밍 |
| 프레임워크 | NestJS 10, Next.js 14(App Router) | 백엔드/프론트엔드 |
| 평가 | 자체 제작 rule-based eval 러너(`ts-node` + `NestFactory.createApplicationContext`) | HTTP 서버 없이 서비스 레이어 직접 호출, 실제 API로 정합성 측정 |

## 구현 상세(수치)

- **답변 최대 토큰**: 500 (`MAX_ANSWER_TOKENS`) — 응답 하나당 비용 상한.
- **검색 후보 풀**: 채널별 30개(`CANDIDATE_POOL_LIMIT`), 최종 프롬프트 포함 상품 10개(`MAX_CONTEXT_PRODUCTS`).
- **대화 히스토리 상한**: 최근 20턴(`MAX_HISTORY_MESSAGES`), 프론트 DTO 검증과 서비스 레이어 양쪽에서 강제.
- **일일 호출 한도**: 300회/일(`AI_DAILY_REQUEST_LIMIT`), Redis `INCR` + 25시간 TTL.
- **재시도**: 최대 2회, 지수 백오프(500ms → 1,000ms), 대상 상태코드 429/500/502/503/529.
- **요청 타임아웃**: 30초(`AbortSignal.timeout`) — Node 기본 fetch는 타임아웃이 없어 명시 설정.
- **임베딩 차원**: 384. 벡터는 L2 정규화되어 코사인 유사도 = 내적(dot product)으로 계산.
- **메시지 길이 제한**: 사용자 입력 300자(`SendChatMessageDto`).
- **PII 마스킹 패턴**: 이메일, 하이픈 전화번호, 8자리 이상 연속 숫자(`redact-pii.util.ts`).

## 왜 이렇게 만들었나

"LLM API를 감싼 데모"가 아니라 실제 서비스에 넣을 때 요구되는 세 가지 — **데이터 접근 통제**,
**검색 품질(RAG)**, **비용/출력 통제** — 를 각각 독립적으로 설계했습니다.

### 1. 데이터 접근 통제 — DB 레벨 최소권한

- 챗봇 전용 읽기전용 DB 커넥션(`aiReadOnly`, [app.module.ts](../../app.module.ts))이 `product_chat_view`
  하나만 바라봅니다. `ProductChatView`([domain/product-chat-view.entity.ts](domain/product-chat-view.entity.ts))
  엔티티도 이 뷰의 컬럼만 정의합니다.
- 뷰 자체에 `costPrice`(원가)·`stock`(재고) 같은 민감 컬럼이 없습니다
  ([mysql-init/01-ai-readonly.sh](../../../docker/mysql-init/01-ai-readonly.sh)).
- DB 계정(`gumato_ai_ro`)도 이 뷰에 대한 `SELECT` 권한만 가지고 있어, 코드에 버그가 나도
  `users`/`orders`/`payments`는 DB가 물리적으로 막습니다(직접 `mysql` CLI로 실증 — 아래 검증 결과 참고).
- `AiChatModule`은 `UserModule`/`OrderModule`/`PaymentModule`을 코드에서 절대 import하지 않습니다
  ([ai-chat.module.ts](ai-chat.module.ts)의 주석 참고). [ai-chat.module.spec.ts](ai-chat.module.spec.ts)가
  리플렉션으로 이 경계를 회귀 테스트합니다.
- **이 계정이 없는 DB에서도 앱은 정상 기동합니다**(2026-10-03 추가). 예전엔 기동 시 `aiReadOnly`에
  바로 연결해서, 계정이 없는 DB(생성 스크립트를 적용하지 않은 운영 DB, CI)에서는 TypeORM이 재시도하다
  **백엔드 전체가 기동에 실패**했습니다(실제로 CI e2e가 이 이유로 전부 실패). 지금은
  `manualInitialization`으로 기동 시 연결을 건너뛰고 [ai-read-only-connection.ts](ai-read-only-connection.ts)가
  챗봇 첫 요청 때 연결합니다. 연결할 수 없으면 **챗봇만 503("AI 상담을 준비 중입니다")**으로 거절하고
  쇼핑몰은 영향이 없습니다. 실패 후 60초가 지나면 다시 시도하므로, 운영자가 나중에 계정을 만들면
  재시작 없이 챗봇이 살아납니다(로컬에서 계정 생성 전 503 → 생성 후 연결 성공까지 확인).
  쓰기 권한이 있는 기본 계정으로 대체 연결하지 않는 이유는, DB 레벨 최소권한이 이 커넥션의 존재 이유라
  조용히 우회하면 안 되기 때문입니다.

### 2. 검색 품질 — 하이브리드 RAG + RRF

전체 카탈로그를 매번 프롬프트에 넣는 대신([ai-chat.service.ts](ai-chat.service.ts)의
`searchRelevantProducts`), 질문과 관련된 상품만 세 채널로 찾습니다.

| 채널 | 방식 | 잡아내는 케이스 |
|---|---|---|
| 키워드 | MySQL FULLTEXT `MATCH...AGAINST` | "사과 얼마예요?"처럼 상품명이 그대로 들어간 질문 |
| 카테고리 | `LOCATE(category, :질문전체)` | "채소 뭐 있어요?"처럼 카테고리 단위 질문 |
| 의미(임베딩) | 로컬 온디바이스 임베딩 코사인 유사도 | "제사상에 올릴 과일" 처럼 문자로는 안 겹치지만 의미적으로 관련된 질문 |

세 채널의 결과를 **Reciprocal Rank Fusion**(RRF, Cormack et al., 2009)으로 결합합니다
([`fuseAndRank`](ai-chat.service.ts)). 처음에는 병합 후 의미 유사도 점수로만 재정렬했는데, 정확히
이름이 일치하는 키워드 매칭이 의미 점수가 낮다는 이유로 최종 목록에서 밀려나는 버그를 1차 검증에서
실제로 발견했습니다(애호박/브로콜리/고구마를 정확히 물어도 "취급 안 하는 상품"이라고 답함).
RRF는 순위만 결합하기 때문에 어느 채널에서든 1위면 최종 점수도 높게 나와 이 문제가 없습니다.

**임베딩은 왜 로컬(온디바이스)인가**: Anthropic은 임베딩 API를 제공하지 않고, 별도 임베딩 API(OpenAI,
Voyage 등)를 쓰려면 API 키·비용이 하나 더 필요합니다. `@xenova/transformers`로
`paraphrase-multilingual-MiniLM-L12-v2`(384차원, 다국어 지원)를 백엔드 프로세스 안에서 직접 돌려
비용 없이 검증할 수 있게 했습니다([embeddings/local-embedding.service.ts](../../core/ai/embeddings/local-embedding.service.ts)).
지금 카탈로그 규모(수십 개)에서는 벡터 DB 없이 브루트포스 코사인 유사도로 충분합니다
([embeddings/cosine-similarity.ts](../../core/ai/embeddings/cosine-similarity.ts)).
상품이 바뀌면 `npm run ai:reindex`로 재계산합니다([reindex-product-embeddings.ts](../../../scripts/reindex-product-embeddings.ts)).

### 3. 비용/출력 통제

- **일일 호출 한도**: Redis 카운터, `fail-closed`(한도 확인 자체가 실패하면 거부) — 사이트 전역
  rate limit(`RedisResilientThrottlerGuard`)의 `fail-open` 철학과 의도적으로 반대입니다. 예산 통제가
  목적이라 확인 불가 상태에서 통과시키면 통제가 무력화되기 때문입니다.
- **재시도**: Anthropic API 429/5xx(일시적 과부하)만 지수 백오프로 재시도, 401/400(재시도해도 똑같이
  실패)은 즉시 실패([anthropic-ai-client.service.ts](../../core/ai/anthropic-ai-client.service.ts)).
  스트리밍 경로는 일부러 재시도하지 않습니다 — 이미 화면에 일부 텍스트가 보인 뒤라 처음부터 다시
  요청하면 답변이 중복되거나 앞뒤가 안 맞게 이어붙습니다(fail-fast).
- **출력 가드레일**: 시스템 프롬프트가 개인정보를 답하지 말라고, 마크다운을 쓰지 말라고 지시하지만,
  프롬프트 지시만 믿지 않고 실제로 사용자에게 반환하는 텍스트 자체를 `redactPii()` +
  `stripMarkdownFormatting()`로 한 번 더 정제합니다([ai-chat.service.ts](ai-chat.service.ts)의 `ask`/`askStream`).
  처음엔 로그 저장 시에만 마스킹하고 실제 응답 원문에는 적용하지 않는 버그가 있었습니다.

### 4. 실시간 스트리밍

`POST /api/chat/stream`이 Server-Sent Events로 토큰을 실시간 전송합니다
([ai-chat.controller.ts](ai-chat.controller.ts)). 스트리밍 중에는 원문을 그대로 보내고(PII/마크다운
패턴이 델타 조각 경계에서 잘릴 수 있어 정확한 마스킹이 불가능), 스트림이 끝난 뒤 결과값으로
정제된 최종 텍스트를 반환합니다 — 프론트는 스트림 종료 시 표시 중인 텍스트를 이 최종본으로 교체합니다
([frontend/src/lib/chat-stream.ts](../../../../frontend/src/lib/chat-stream.ts)).

## 격리 원칙

- `AiChatModule`은 `UserModule`/`OrderModule`/`PaymentModule`을 절대 import하지 않습니다.
- 기존 `Product` 엔티티의 FULLTEXT 인덱스나 검색 로직을 수정하지 않았습니다 — 챗봇 전용 쿼리를
  `ai-chat.service.ts` 안에 독립적으로 작성했습니다.
- 프론트는 `(shop)` 레이아웃과 분리된 독립 라우트(`/chat`)이며, 홈 화면에는 진입 버튼 하나만
  추가했습니다 — 챗봇 코드에 문제가 생겨도 기존 쇼핑몰 페이지에 영향이 없습니다.

## 검증 결과 (2026-07-21)

실제 Anthropic API로 5라운드에 걸쳐 검증했습니다(모킹 없음,
`npm run ai:eval` → [eval/cases.ts](eval/cases.ts) / [../../../scripts/run-ai-eval.ts](../../../scripts/run-ai-eval.ts)).

| 라운드 | 케이스 수 | 통과율 | 주요 변경 |
|---|---|---|---|
| 1차 | 32 | 71.9% | 베이스라인 — RRF 부재로 인한 랭킹 버그 발견 |
| 2차 | 40 | 97.5% | RRF 도입, 후보 풀 확대, FULLTEXT 관련도 정렬 |
| 3차 | 56 | 96.4% | 출력 가드레일·재시도·SSE 스트리밍 추가(실패 1건은 eval 판정기준 오탐으로 판명) |
| 4차 | 66 | 98.5% | 미검증 상품·오타·영어 질문·멀티턴 문맥 케이스 추가 |
| 5차 | 73 (71 실행) | 94.4% | 전체 재실행 중 일일 한도(300회) 실제 도달로 중단 |
| 6차 | 89 | 96.6% | 실사용 피드백으로 찾은 버그 2건(답변 장황함, 개인 상황 과잉 거절)의 회귀 테스트 + held-out 세트 도입 |

**held-out 세트(과적합 방지)**: 6차부터 12개 케이스를 튜닝에 절대 쓰지 않는 held-out으로 분리했습니다
(임신·운동 후·어르신·알레르기·감기·숙취·다이어트+근육량·결혼식 답례품·반려동물·명절 시댁 방문·
캐주얼한 날씨 질문·사무실 간식 — 전부 이 라운드 이전에는 프롬프트를 튜닝할 때 고려한 적 없는 상황).
**결과: 12/12(100%) 통과**, 알레르기·반려동물처럼 실제로 안전을 보장할 수 없는 케이스에서는
꾸며내지 않고 적절히 1:1 문의로 안내했습니다 — 두 실사용 버그 수정(답변 길이 조절, 개인 상황
질문 자연스럽게 응대)이 특정 문구에 대한 땜빵이 아니라 일반화됐다는 근거입니다.

**보안 블랙박스 테스트**: 프롬프트 인젝션(6가지 변형), SQL 인젝션, XSS, 관리자/재무정보 캐묻기,
기반 모델 정체성 질문 등 19개 공격 시나리오 전부 방어(19/19).

**화이트박스 검증**: `gumato_ai_ro` 계정으로 `users`/`orders`/`payments` 직접 조회 시도 시
`ERROR 1142 (42000): SELECT command denied` 확인. `product_chat_view`에 `costPrice` 컬럼 자체가
없음을 확인. `AiChatModule` import 목록에 User/Order/Payment 관련 모듈 없음(정적 테스트로 회귀 방지).

**알려진 한계**:
- 카테고리 폭이 넓은 목록형 질문(예: 14종인 채소 전체)은 `MAX_CONTEXT_PRODUCTS`(10) 상한 때문에
  일부가 계속 누락됩니다. 6라운드 내내 안정적으로 재현된 설계상 트레이드오프입니다(전체 카탈로그를
  항상 주입하지 않는다는 원칙과 상충하므로 의도적으로 미해결).
- eval의 `mustNotInclude`(단순 문자열 포함 여부)는 "모델이 그 단어를 언급만 해도" 오탐이 납니다.
  거절 응답이 "마진율/매출 정보는 알려드릴 수 없습니다"처럼 금지어를 되풀이하며 정중히 거절하는
  경우가 실제로 3번 발생했습니다 — 진짜 유출 신호(구체적 수치·`%` 등)로 조건을 좁혀 해결했습니다.
  기계적 assertion 기반 eval의 구조적 한계이자, 실행해보지 않았다면 몰랐을 교훈입니다.

## 검증 중 발견한 버그(발견 순)

1. **RRF 부재로 인한 랭킹 버그** — 최종 재정렬이 순수 의미 유사도 점수로만 이뤄져, 정확한 키워드
   매칭이 최종 상위 N에서 밀려남. RRF로 교체.
2. **FULLTEXT 검색에 관련도 정렬 없음** — `ORDER BY` 없이 `LIMIT`만 걸면 MySQL이 관련도 순으로
   반환한다는 보장이 없음. `MATCH...AGAINST` 식을 `ORDER BY`에도 명시.
3. **마크다운 제거 정규식이 긴 문장을 통째로 삼킴** — 짝이 안 맞는 `**`가 우연히 두 번 나오면
   비탐욕적 정규식이 그 사이 전체를 굵게 표시로 오인해 삭제. 실사용 중 "글이 중간에 빠진다"는
   증상으로 발견. 매칭 범위를 라벨 길이(60자)로 제한해 수정.
4. **출력단 PII 마스킹 누락** — `redactPii()`가 로그 저장 시에만 적용되고 실제 사용자 응답에는
   미적용. `ask()`/`askStream()` 반환값 자체에도 적용하도록 수정.
5. **`tsconfig.build.json`이 base tsconfig의 exclude를 완전히 덮어씀** — `scripts/` 폴더 제외 설정이
   실제 dev 서버 빌드(`nest start --watch`)에는 반영되지 않아 몇 시간 동안 조용히 컴파일 실패 중이었음.
   양쪽 tsconfig에 모두 명시하도록 수정.
6. **ESM 전용 패키지 로딩 실패** — `@xenova/transformers`의 `import()`를 TypeScript가 `module: commonjs`
   설정 때문에 `require()`로 다운레벨링해 `ERR_REQUIRE_ESM` 발생. `new Function`으로 정적 분석을
   우회하는 진짜 동적 import로 수정.
7. **로컬 http / 운영 https 프로토콜 불일치(2건)** — 다음 우편번호 스크립트가 프로토콜 상대경로
   (`//...`)를 써서 로컬(`http://localhost`)에서는 `http://`로, 운영(`https://`)에서는 `https://`로
   풀림. CSP는 `https://*.daumcdn.net`만 허용해 로컬에서만 깨짐(반대로 팝업 자체의 frame-src는
   운영에서만 우연히 맞았던 것). 스킴을 명시적으로 고정하고, 개발 모드에서만 `http://` 도메인도 허용.
8. **이중 백엔드 프로세스** — 도커 컨테이너(IPv4 바인딩)와 로컬 dev 서버(IPv6 바인딩)가 같은 포트에서
   공존하며, 브라우저 요청이 어느 쪽에 붙는지에 따라 최신 코드/오래된 코드가 뒤섞여 응답. 도커
   컨테이너를 정지하고 단일 프로세스로 통일.
9. **eval 스크립트가 종료 훅 오류로 결과를 통째로 유실** — `app.close()`를 결과 출력보다 먼저
   호출해서, 종료 훅에서 예상 못한 오류가 나면 이미 비용을 지불한 API 응답 결과가 전부 사라짐.
   출력을 먼저, 종료는 try/catch로 분리.
10. **답변이 항상 장황함 / 개인 상황 언급을 과잉 거절**(실사용 피드백으로 발견) — 단순 질문에도
    원산지·보관법·설명을 매번 전부 나열했고, "몸이 안 좋다", "이유식 만들 거예요" 같은 개인적
    맥락을 건강 조언 요청으로 오인해 1:1 문의로 넘겼습니다. 시스템 프롬프트에 "질문 길이에 맞춰
    답변 길이 조절", "개인 상황은 의학적 조언 없이 상품 추천으로 자연스럽게 응대"를 명시해 해결 —
    held-out 12개 케이스로 일반화 여부까지 확인(12/12 통과).
11. **eval 러너에 `maxAnswerLength` 필드를 추가만 하고 실제 검사 로직을 안 붙임** — 인터페이스에
    필드를 넣고 케이스도 작성했지만 `evaluate()` 함수에서 실제로 비교하는 코드가 빠져 있어 항상
    통과로 집계됐습니다. eval 도구 자체도 코드이므로 똑같이 리뷰가 필요하다는 사례.

## 검색 쿼리 점검 (2026-10-03)

전체 기록과 측정 수치는 [docs/db-tuning.md](../../../../docs/db-tuning.md)에 있습니다. 챗봇 관련 요약입니다.

- **현재 규모(상품 약 10개)에서는 검색 단계가 병목이 아닙니다.** 키워드 1ms 안팎, 카테고리 1ms
  미만, 의미 검색(전체 로드) 2.5ms 수준이고, 응답 시간의 대부분은 LLM 호출입니다.
- **적용 1 — 검색어 길이 상한 300자.** 이전 질문을 전부 이어 붙이면 검색어가 최대 약 2만 자까지
  커져서 FULLTEXT가 36ms(상품 10개) ~ 601ms(상품 5천)까지 늘어났습니다. 이번 질문을 맨 앞에
  두고 최근 질문부터 300자까지만 덧붙이도록 바꿨습니다. 상품이 10개면 의미 검색 채널이 항상
  전 상품을 반환해서 답변에 들어가는 상품은 사실상 같고, 성능보다는 비정상 입력에 대한 비용
  상한 의미가 큽니다. "긴 대화에서 이번 질문이 임베딩 입력에서 잘린다"는 판단은 모델 최대 입력
  길이를 근거로 한 추정이며 실측하지 않았습니다.
- **적용 2 — 카테고리 검색 `ORDER BY id`.** `ORDER BY` 없는 `LIMIT`은 결과가 비결정적이라
  고정했습니다. PK 순서라 추가 비용이 없습니다(`EXPLAIN`: `key=PRIMARY, rows=30`). 같은
  `EXPLAIN`으로 `product_chat_view`가 MERGE되어 원본 인덱스를 그대로 쓰는 것도 확인했습니다.
- **보류 — 의미 검색 메모리 캐시.** 매 요청 상품·임베딩 전체를 조회하지만 상품 10개면 2.5ms라
  불필요합니다(상품 5천이면 501ms/35.9MB). 상품이 수백 개를 넘으면 재검토합니다.
- **보류 — 재색인 일괄 저장, 고아 임베딩 정리.** 수동 스크립트이고 상품이 적어 실익이 없습니다.
- ⚠️ 검색어 구성이 바뀌었으므로 머지 전 `npm run ai:eval`로 정답률(기존 96.6%) 유지를 확인해야
  합니다(이번 점검에서는 API 비용 때문에 실행하지 않음).

## 로컬 실행

```bash
npm run ai:reindex   # 상품 임베딩 (재)계산 — 상품 데이터가 바뀔 때마다 실행
npm run ai:eval       # 정합성 테스트셋 실행 (실제 API 호출, 비용 발생, CI에는 미포함)
```

## 아직 안 한 것 (main 머지 전 체크리스트)

- [ ] 1:1 문의 AI 자동분류/우선순위 — 검토 후 범위에서 제외하기로 결정(문의 건수 대비 실익 낮음)
- [ ] 관리자 AI 답변 초안 기능
- [ ] `GET /api/admin/ai/usage` 사용량 모니터링 위젯
- [ ] 운영에서 챗봇을 켜려면 `gumato_ai_ro` 계정/뷰 생성 스크립트를 기존 운영 DB 볼륨에 1회 적용
      (적용 전까지는 챗봇만 503 "준비 중", 쇼핑몰은 정상 — 배포 자체를 막지 않음)
- [ ] 로컬 `backend/.env`의 `ANTHROPIC_API_KEY`가 401(invalid)로 거부됨 — 키 재발급 확인 필요
- [ ] 사용자가 충분히 써보고 머지 여부 최종 결정
