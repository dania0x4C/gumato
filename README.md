# 규마토 (Gumato)

산지 농가에서 소비자에게 바로 배송하는 신선 농산물 직거래 커머스 플랫폼입니다. NestJS + Next.js로 만든 MVP이며, 실제 결제·배송·법적 고지 요건까지 고려해서 설계했습니다.

## 주요 기능

### 상품
- 홈 화면에서 바로 검색 가능한 상품 목록 (페이지네이션, 관련도순 정렬 — 별도 /products 페이지 없이 홈에 통합). 상품명/설명에 MySQL FULLTEXT 인덱스(ngram 파서, 한글 대응)를 두고 `MATCH ... AGAINST`로 검색해, 검색어가 많이·집중적으로 등장하는 상품이 위로 올라옵니다(단순 포함 여부만 보던 기존 방식 대비)
- 무게·수량 옵션 지원 (예: 사과 1kg / 3kg — 옵션별로 가격과 재고, 원가를 따로 관리)
- 원산지, 보관방법(냉장/실온/냉동) 표시
- S3 presigned URL 기반 이미지 업로드 (자격증명 미설정 시 503으로 우아하게 실패)
- 재고 부족 임계치 알림 (정확한 재고 수는 고객에게 노출하지 않고, "품절임박" 힌트만 제공)
- 장바구니 담을 수 있는 수량은 실제 재고를 기준으로 상한 적용 (정확한 재고 수는 노출하지 않음)
- 품절 상품(또는 옵션)에 이메일/전화번호로 재입고 알림 신청 가능 (회원가입 불필요). 관리자가 재고를 0에서 1 이상으로 바꾸면 자동으로 발송
- 회원은 상품을 찜(위시리스트)해두고 마이페이지 상단 메뉴의 "찜한 상품"에서 모아볼 수 있음. 판매중지된 상품도 목록에서 표시(구매는 불가)

### 주문 · 결제
- 회원 주문 + 비회원 주문(주문번호+연락처로 조회)
- 배송비 + 무료배송 기준금액 (상품 합계가 기준 이상이면 배송비 무료, 장바구니에서 "N원 더 담으면 무료배송" 안내)
- 무통장입금 결제 (실제 동작) + 카드 결제(토스페이먼츠 결제위젯, 실제 동작) — 토스페이/카카오페이는 아직 Strategy 스텁
- 카드 결제는 결제위젯이 카드번호를 토스 서버로 직접 전달해 우리 서버는 카드 정보를 다루지 않음(PCI-DSS 부담 없음). 결제창 리다이렉트로 돌아온 금액을 서버가 DB에 저장된 실제 주문 금액과 재검증한 뒤에만 토스 승인 API를 호출(위·변조 방지)
- 결제 요청 응답에 담긴 실제 입금 계좌(은행명/계좌번호/예금주)를 회원·비회원 체크아웃 화면에 그대로 표시 (계좌 미설정 시에는 안내 문구로 대체)
- 입금기한(기본 24시간) 자동취소 크론 — 기한이 지나면 주문 취소 + 재고 자동 복구
- 재고 차감/복구는 비관적 락(pessimistic lock) + DB 트랜잭션으로 동시 주문 시에도 초과 판매 방지
- 결제 확인과 주문 상태 변경은 하나의 트랜잭션으로 묶여서, 결제만 확정되고 주문은 취소된 상태로 남는 데이터 불일치를 방지
- 장바구니 상품이 그 사이 품절/삭제되거나 가격이 바뀐 경우를 감지해 안내 + 복구 수단(장바구니 비우기) 제공
- 환불 처리 시 발송 전(결제대기/입금확인/배송준비) 주문은 자동으로 취소 + 재고 복구. 배송중/배송완료 이후 환불은 실물 반품 확인이 필요한 영역이라 상태를 자동으로 건드리지 않고 매출 집계에서만 제외
- 마이페이지에는 최근 주문 1건만 보여주고, 검색·상태 필터가 가능한 전체 주문 내역은 별도 페이지(/order-history)에서 확인
- 쿠폰(비율/정액 할인, 최소 주문금액·최대 할인한도·유효기간·사용횟수 한도 설정 가능)을 체크아웃에서 적용 가능. 체크아웃 화면의 미리보기는 참고용이고, 실제 주문 생성 트랜잭션 안에서 행 잠금으로 다시 검증 후 사용횟수를 늘려 동시에 여러 명이 한도가 얼마 안 남은 쿠폰을 써도 한도를 넘기지 않음

### 배송
- 관리자가 택배사/송장번호를 등록하면 자동으로 배송중 상태로 전환
- 주문 상태 전이는 상태머신으로 강제 (예: 배송완료 → 결제대기로 되돌리기 등 불가능한 전이 차단)
- 모든 상태 변경은 이력(OrderStatusHistory)으로 남음

### 리뷰
- 배송완료된 실구매자만 작성 가능 (허위 리뷰 방지)
- 상품당 1회만 작성 가능, 본인 리뷰만 삭제 가능
- 작성자 이름은 마스킹 처리(홍길동 → 홍*동)해서 노출

### 회원
- 회원가입(약관·개인정보처리방침 동의 필수)/로그인(JWT)
- 비밀번호 재설정: 원본 토큰은 알림으로만 전달하고 DB에는 해시만 저장, 1회용
- 관리자 권한은 ADMIN_EMAILS 화이트리스트 이메일로 가입할 때 ADMIN_BOOTSTRAP_TOKEN까지 함께 보내야 즉시 부여됩니다(이메일 주소만으로 선점 가입하는 것을 막기 위함). 그 외에는 일반 회원으로 가입 후 기존 관리자가 마이페이지에서 본인 비밀번호를 재확인하고 승격

### 관리자
- 상품/재고/옵션 관리 — 이름 검색 + 서버 페이지네이션, 옵션 관리 패널은 해당 상품 행 바로 아래에서 펼쳐짐
- 주문·결제 관리 — 상태 필터 + 정렬(결제확인순/최신순/금액순 등), 입금확인/환불/배송등록, 현재 조건에 맞는 주문을 엑셀로 내보내기(배송 기록·포장용)
- 매출 대시보드 — 일/월/년 단위 매출·매입원가·이익 추이, 상품(그룹)별/카테고리별 매출 랭킹(토글 전환)과 상세 거래내역(가계부 형태), 기간별 환불 건수·금액 표시. DB 연결이 한국시간(KST) 기준이라 자정 근처 결제도 실제 날짜로 집계되고, 상단 요약 카드도 상세 패널과 동일하게 결제확인(CONFIRMED) 기준이라 배송 이후 환불된 주문이 두 곳에서 다르게 잡히지 않음
- 동일 상품 연결(groupId) — 이름을 바꿔 재등록한 상품(예: "양파" → "햇양파")도 매출 통계에서 하나로 합산
- 원가 스냅샷 — 주문 시점의 원가를 항목별로 저장해, 나중에 원가가 바뀌어도 과거 주문의 마진이 정확하게 유지됨
- 재고 입출고 이력 — 판매/주문취소 복구/관리자 수동조정으로 재고가 언제 얼마나 바뀌었는지 상품별로 추적(상품 확장 패널의 "재고 입출고 이력" 탭)
- 쿠폰 관리 — 비율/정액 할인 쿠폰 생성, 사용 현황(사용횟수/한도) 확인, 중지/재개
- 회원 권한 관리
- 활동 감사로그: 상품 수정, 옵션 변경, 회원 권한 변경, 리뷰 강제삭제, 결제 확인/환불, 쿠폰 생성/수정 등 기록

### 법적 요건 (전자상거래법 · 농수산물 원산지 표시법 · 개인정보보호법 대응)
- 이용약관/개인정보처리방침/환불정책 placeholder 페이지 + 실제 사업자정보는 환경변수로 주입
- 배송 방법 및 소요기간(공급시기) 고지
- 신선식품 청약철회 제한 안내 + 체크아웃 시 동의 체크박스 (체크 안 하면 서버 요청 전 프론트에서부터 차단, HTML `required` 우회에 대비한 이중 검증)
- 결제대금예치(에스크로)·소비자피해보상보험·채무지급보증계약 미가입 사실을 결제 전 화면과 이용약관에 고지 (전자상거래법 제24조 — 실제 가입 시 `NEXT_PUBLIC_HAS_PURCHASE_PROTECTION=true`로 전환)
- 원산지는 상품 등록 시 선택이 아닌 필수 입력값 (농수산물의 원산지 표시 등에 관한 법률 대응 — DTO/관리자 폼 양쪽에서 강제)
- 개인정보처리방침에 쿠키·로컬스토리지 사용 안내, 만 14세 미만 아동 관련 조항 명시
- 회원가입 시 약관/개인정보처리방침 동의 필수

### SEO
- sitemap.xml(상품 목록 자동 포함), robots.txt, 상품별 동적 title/description, Open Graph 태그

## 보안

- **JWT**: 매 요청마다 DB에서 최신 role을 다시 조회 (토큰에 박제된 권한이 아니라 실시간 권한을 사용 — 관리자 권한 회수가 토큰 만료를 기다리지 않고 즉시 반영됨). 서명 알고리즘(HS256)을 명시적으로 고정해 알고리즘 혼동 공격을 방지. 인증 실패 시 일관된 한글 메시지 반환.
- **로그인 타이밍 공격 방지**: 존재하지 않는 이메일로 로그인 시도해도 존재하는 이메일과 동일한 시간이 걸리도록 더미 해시와 비교 (응답 시간으로 가입 여부를 추측할 수 없음).
- **관리자 계정 선점 방지**: ADMIN_EMAILS는 사업자 정보 등 외부에 노출될 수 있는 문자열이라, 그 이메일 형식만 흉내내 먼저 가입하면 실제 소유자보다 앞서 관리자 권한을 가로챌 수 있습니다. 그래서 이메일이 일치해도 서버에만 있는 ADMIN_BOOTSTRAP_TOKEN까지 함께 보내야 즉시 승격되고, 그렇지 않으면 항상 일반 회원으로 가입됩니다.
- **비밀번호**: bcrypt 해시 저장, DB 컬럼도 `select: false`로 기본 조회에서 제외되어 있어(로그인 등 필요한 곳에서만 명시적으로 함께 조회) Order/Review 등이 User를 함께 불러올 때 실수로 해시가 딸려오지 않습니다. 재설정 토큰은 원본이 아닌 SHA-256 해시로 저장되고 1회용.
- **Rate limiting**: 로그인/회원가입/비밀번호 찾기·재설정, 회원·비회원 주문 생성, 결제 시작, 리뷰 작성·삭제 등 민감한 쓰기 작업에 개별 제한 적용. 카운터는 Redis에 저장되어(인메모리 아님) 백엔드 재시작·재배포에도 유지되고, 나중에 인스턴스를 여러 대로 늘려도 인스턴스 간에 카운터가 공유됩니다. Redis 저장소 조회 자체가 실패(장애/타임아웃)하면 전역 가드가 API 전체를 막지 않도록 fail-open으로 요청을 통과시키고 Sentry로 보고합니다 (rate limit은 보조 방어선이지 핵심 기능이 아니므로, 없는 것보다 API 전체가 죽는 게 더 나쁩니다).
- **주문 수량 상한**: 상품 응답의 `maxOrderQuantity`(최대 99, 재고가 더 적으면 그만큼)는 서버 측에서도 동일하게 강제됩니다. 프론트 표시만 믿지 않고 DTO 검증에서 재차 확인합니다.
- **입력 검증**: 전역 ValidationPipe(whitelist + forbidNonWhitelisted)로 정의되지 않은 필드는 요청 단계에서 차단.
- **보안 헤더**: 백엔드는 Helmet 적용 (HSTS, X-Frame-Options, X-Content-Type-Options 등). 프론트엔드(Next.js)도 별도로 CSP/X-Frame-Options/Referrer-Policy/Permissions-Policy를 응답 헤더에 설정해, JWT를 저장하는 localStorage에 XSS로 접근하려는 스크립트/프레임 삽입을 막습니다.
- **trust proxy**: 리버스 프록시 뒤에 배포할 때만 `TRUST_PROXY=true`로 켜도록 설계 — 직접 노출된 상태에서 켜두면 X-Forwarded-For 위조로 rate limit이 우회될 수 있어 기본값은 꺼짐. 이 값을 깜빡하면 프록시 뒤에서 모든 방문자가 같은 IP로 보여 로그인/가입 rate limit이 방문자 전체 합산으로 적용되므로, `/api/health` 응답의 `clientIp`로 배포 직후 실제 클라이언트별 IP가 잡히는지 눈으로 확인할 수 있습니다.
- **DB 자격증명**: docker-compose.yml의 MySQL 계정/비밀번호는 로컬 개발 편의를 위한 기본값(root/gumato)이고, 저장소 루트 `.env`의 `MYSQL_ROOT_PASSWORD`/`MYSQL_USER`/`MYSQL_PASSWORD`로 덮어쓸 수 있습니다(운영 배포 시 필수, DEPLOYMENT.md 참고).
- **에러 응답**: 예상치 못한 서버 오류는 내부 정보(스택, DB 에러 메시지 등)를 감추고 일반 메시지만 반환.
- **개인정보 최소 노출**: 리뷰 작성자 이름 마스킹, 정확한 재고 수 비공개(boolean 힌트만), 비회원 주문조회는 주문번호+연락처가 모두 일치해야 하며 어느 쪽이 틀렸는지 구분하지 않음(열거 공격 방지). SMS/이메일 발송업체(솔라피/Resend)가 실패 응답에 요청 내용(수신번호·이메일)을 그대로 돌려줘도, 로그에 남기기 전에 마스킹합니다. 주문번호의 임의 부분은 비회원 주문조회 인증 요소의 절반을 담당하는 만큼 `Math.random()`이 아닌 암호학적으로 안전한 난수(`crypto.randomBytes`)로 생성됩니다.
- **에러 트래킹(Sentry)**: 예상치 못한 서버 오류(5xx)와 프론트엔드 런타임 오류를 실시간으로 수집합니다. 검증 실패 등 정상적인 4xx는 노이즈를 줄이기 위해 보내지 않습니다. `SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN`이 비어있으면(기본값) 아무 것도 전송하지 않습니다. 주문 접수/입금확인/재입고/비밀번호 재설정 알림은 실패해도 본 흐름(주문·결제 등)을 막지 않도록 백그라운드로 처리되는데, 예전에는 실패가 완전히 조용히 사라져서 알림 채널이 통째로 고장나도 알아챌 방법이 없었습니다. 지금은 이런 실패도 Sentry로 명시적으로 보고합니다.
- **감사로그(Audit Log)**: 상품/옵션 변경, 회원 권한 변경, 리뷰 강제삭제, 결제 환불에 더해 쿠폰 생성/수정도 기록합니다(할인율·한도를 직접 좌우해 금전적으로 민감함).

## 기술 스택

- **Backend**: NestJS, TypeORM, MySQL, Redis(rate limit 저장소), JWT(Passport), class-validator, @nestjs/throttler, @nestjs/schedule, Sentry(에러 트래킹)
- **Frontend**: Next.js(App Router), Tailwind CSS, Zustand, xlsx(관리자 주문 엑셀 내보내기), Sentry(에러 트래킹)
- **Infra**: Docker Compose, GitHub Actions CI/CD

## 테스트

- **단위 테스트** (`backend/src/**/*.spec.ts`, 238개): 핵심 도메인 로직(재고 락, 결제-주문 트랜잭션 원자성, 상태머신, 가드, 예외 필터, 매출/마진/카테고리/환불 집계, 재고 입출고 이력, 카카오 알림톡/SMS/이메일 발송, 카드 결제 승인/취소, 쿠폰 할인 계산/동시성, 재입고 알림, 위시리스트, 관리자 계정 선점 방지, Redis 장애 시 rate limit fail-open, 검색 관련도 정렬, 주문번호/수량 검증 등)을 각 기능 옆에 동반. `npm run test`
- **E2E 테스트** (`backend/test/app.e2e-spec.ts`, 17개): 실제 DB에 붙여 회원가입→로그인→인가, 상품 조회, 비회원 주문→무통장입금 결제→주문조회 전체 흐름, 입력값 검증을 HTTP 레벨로 검증. `npm run test:e2e`
  - 카드(토스페이먼츠)/토스페이/카카오페이, 실제 SMS/이메일, 실제 S3 자격증명처럼 이 환경에 없는 외부 연동은 검증 대상에서 제외하고, 대신 "자격증명이 없을 때 안전하게 503을 반환하는지"처럼 그 경계 자체를 검증합니다.
- **프론트엔드 단위 테스트** (`frontend/src/**/*.spec.ts(x)`, Jest + React Testing Library): Zustand 스토어(장바구니 병합/수량변경), 순수 유틸(에러 메시지 변환, 주문상태 라벨), 공용 컴포넌트(Pagination), 그리고 관리자 API 응답 형태가 바뀌었을 때 화면이 깨지지 않는지 확인하는 페이지 레벨 테스트(대시보드)를 포함합니다. `npm run test`
- CI에서는 MySQL 서비스 컨테이너를 띄워 백엔드는 lint → 단위 테스트 → 빌드 → E2E 테스트, 프론트엔드는 lint → 단위 테스트 → 빌드 순으로 실행됩니다.

## 로컬 실행

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up -d --build
```

- Frontend: http://localhost:3001
- Backend API: http://localhost:3000
- Health check: http://localhost:3000/api/health

## 배포

서버비 0원으로 배포하는 전체 절차(Oracle Cloud 무료 VM, 도메인 연결, HTTPS, GitHub Actions 자동 배포)는 [DEPLOYMENT.md](./DEPLOYMENT.md)를 참고하세요.

## 실제 배포 전 체크리스트

코드는 모두 준비되어 있고, 아래는 실제 값/계약이 필요한 항목입니다.

- [ ] 사업자정보 (`NEXT_PUBLIC_COMPANY_*`, `NEXT_PUBLIC_BUSINESS_REG_NO`, `NEXT_PUBLIC_MAIL_ORDER_REG_NO`)
- [ ] 무통장입금 계좌 (`BANK_*`) — 설정하지 않으면 결제 화면에 "계좌 정보를 불러오지 못했습니다" 안내가 표시됩니다
- [ ] 도메인 + HTTPS, `NEXT_PUBLIC_SITE_URL` / `FRONTEND_URL` 실제 도메인으로 변경
- [ ] 운영용 `JWT_SECRET` (강력한 랜덤 값으로 교체, 기본값이면 프로덕션 부팅이 거부됨)
- [ ] 운영용 MySQL 자격증명 — 저장소 루트 `.env`의 `MYSQL_ROOT_PASSWORD`/`MYSQL_USER`/`MYSQL_PASSWORD`를 강력한 값으로 설정(기본값 root/gumato는 로컬 개발 전용이며, `backend/.env`의 `DB_USER`/`DB_PASSWORD`와 반드시 같은 값이어야 함)
- [ ] 리버스 프록시(nginx/ALB 등) 뒤에 배포한다면 `TRUST_PROXY=true` — 배포 직후 `/api/health` 응답의 `clientIp`가 방문자마다 다르게 잡히는지 확인
- [ ] 토스페이먼츠 가맹점 가입 후 발급받은 실제 `TOSS_SECRET_KEY`(백엔드)/`NEXT_PUBLIC_TOSS_CLIENT_KEY`(프론트)로 교체 — 연동 코드는 이미 완성되어 있고, 지금은 키가 없어 카드 결제 버튼이 숨겨지고 시도 시 503을 반환합니다
- [ ] 토스페이/카카오페이 간편결제를 추가로 받으려면 해당 Strategy 클래스(TossStrategy/KakaoPayStrategy)를 실제 연동으로 교체
- [ ] 결제대금예치(에스크로)/소비자피해보상보험/채무지급보증계약 중 하나에 가입하면 `NEXT_PUBLIC_HAS_PURCHASE_PROTECTION=true`로 변경하고 관련 문구를 실제 서비스명으로 수정
- [ ] 솔라피(SMS) 발신번호 사전등록 후 `SOLAPI_API_KEY`/`SOLAPI_API_SECRET`/`SOLAPI_SENDER_PHONE` 설정 — 연동 코드는 이미 완성되어 있고, 값을 넣으면 바로 실제 발송됩니다(비어있으면 콘솔 로그로 대체)
- [ ] 카카오 알림톡을 추가로 받으려면 카카오 비즈니스채널 등록 + 알림톡 템플릿 사전승인 후 `SOLAPI_KAKAO_PF_ID`/`SOLAPI_KAKAO_TEMPLATE_ID` 설정 — 연동 코드는 이미 완성되어 있고, 값이 없으면 자동으로 SMS로 대체됩니다(SMS 자격증명도 없으면 콘솔 로그로 대체)
- [ ] Resend(이메일) 도메인 인증 후 `RESEND_API_KEY`/`EMAIL_FROM_ADDRESS` 설정 — 비밀번호 재설정, 관리자 재고부족 알림에 사용(비어있으면 콘솔 로그로 대체)
- [ ] 이미지 업로드용 스토리지 자격증명. 실제 AWS S3(`AWS_S3_BUCKET`/`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`)를 쓰거나, 비용 없이 쓰려면 Oracle Cloud Object Storage나 Cloudflare R2처럼 S3 호환 스토리지 + `AWS_S3_ENDPOINT`
- [ ] Sentry 프로젝트 생성 후 `SENTRY_DSN`(백엔드)/`NEXT_PUBLIC_SENTRY_DSN`(프론트) 설정 — 비어있으면 에러 트래킹 없이 동작(기능에는 영향 없음). 빌드 시 소스맵을 업로드하려면 `SENTRY_ORG`/`SENTRY_PROJECT`/`SENTRY_AUTH_TOKEN`도 설정
- [ ] 구글 서치 콘솔 / 네이버 서치어드바이저에 sitemap 등록 (도메인 확보 후)
- [ ] 이용약관/개인정보처리방침의 "(입력 필요)" 표시 조항은 실제 서비스 내용에 맞게 채운 뒤 변호사·세무사 등 전문가 검토 필요 (템플릿 상태로는 게시 불가)


## 파일 구조

```text
gumato/
├── docker-compose.yml            # MySQL, Redis, Backend, Frontend 컨테이너 관리 (헬스체크 포함)
├── docker-compose.prod.yml       # 운영 전용 오버레이: Caddy 리버스 프록시 + 자동 HTTPS
├── deploy/Caddyfile              # 도메인 하나로 프론트(/)·백엔드(/api/*) 라우팅
├── DEPLOYMENT.md                 # 무료 서버(Oracle Cloud) 배포 + 도메인 연결 단계별 가이드
├── .github/workflows/ci.yml      # lint/단위테스트/빌드/e2e테스트/도커 이미지 푸시 CI/CD
├── .github/workflows/deploy.yml  # 수동 트리거 시 SSH로 운영 서버에 재배포
│
├── backend/                      # NestJS API 서버
│   ├── src/
│   │   ├── main.ts               # Helmet, trust proxy, CORS, ValidationPipe, 전역 예외 필터
│   │   ├── app.module.ts
│   │   │
│   │   ├── core/                 # 컨텍스트에 종속되지 않는 공통 인프라
│   │   │   ├── config/           # app/db/jwt/bank/admin/order/storage/inventory/shipping/
│   │   │   │                      # notification/email/payment/redis 환경설정
│   │   │   ├── decorators/       # @Roles, @CurrentUser
│   │   │   ├── guards/           # JwtAuthGuard(한글 에러 메시지), RolesGuard
│   │   │   ├── filters/          # 전역 HTTP 예외 필터 (내부 오류 정보 비노출)
│   │   │   ├── health/           # GET /api/health (DB 연결 확인, 도커 헬스체크용)
│   │   │   ├── notification/     # 카카오 알림톡/SMS 발송 (솔라피 연동, 알림톡→SMS→콘솔 로그 순으로 대체)
│   │   │   ├── email/            # 이메일 발송 (Resend 연동, 자격증명 미설정 시 콘솔 로그로 대체)
│   │   │   ├── storage/          # S3 presigned URL 업로드 인터페이스
│   │   │   └── validators/       # 한국 휴대폰번호 정규식, 목록 조회 DTO 공통 page/limit 검증 데코레이터
│   │   │
│   │   └── contexts/             # DDD 바운디드 컨텍스트
│   │       ├── user/             # 회원가입/로그인/비밀번호 재설정/권한 관리
│   │       ├── product/          # 상품, 상품 옵션(무게/수량/원가), 이미지 업로드, 보관방법,
│   │       │                      # 동일 상품 연결(groupId), 재고 입출고 이력(StockMovement),
│   │       │                      # 재입고 알림 신청(RestockSubscription)
│   │       ├── order/            # 주문, 배송, 배송비/무료배송, 입금기한 자동만료, 재고 락,
│   │       │                      # 주문 항목별 원가 스냅샷(unitCostPrice)
│   │       ├── payment/          # 결제 (Strategy 패턴: 무통장입금·카드(토스페이먼츠 위젯) 실동작 /
│   │       │                      # 토스페이·카카오페이 스텁),
│   │       │                      # 환불 시 발송 전 주문 자동취소+재고복구
│   │       ├── review/           # 상품 리뷰 (구매 인증 기반)
│   │       ├── analytics/        # 관리자 매출/마진 집계 (기간별·상품 그룹별·카테고리별, 기간별 환불
│   │       │                      # 건수/금액) — QueryBuilder 집계 쿼리
│   │       ├── coupon/           # 쿠폰(비율/정액 할인), 주문 생성 트랜잭션 안에서 행 잠금으로
│   │       │                      # 재검증 후 사용횟수 증가
│   │       ├── wishlist/         # 회원 찜(위시리스트)
│   │       └── audit-log/        # 관리자 활동 감사로그
│   │
│   ├── test/                     # e2e 테스트 (jest-e2e.json, app.e2e-spec.ts)
│   ├── Dockerfile
│   └── package.json              # 각 기능 옆에 *.spec.ts 단위테스트 동반
│
└── frontend/                     # Next.js 웹 클라이언트
    ├── src/
    │   ├── app/
    │   │   ├── sitemap.ts        # /sitemap.xml (상품 목록 동적 포함)
    │   │   ├── robots.ts         # /robots.txt
    │   │   │
    │   │   ├── (shop)/           # 고객용 쇼핑몰 화면 (모바일 반응형)
    │   │   │   ├── page.tsx      # 홈 (상품 목록 + 검색, 페이지네이션 — 별도 /products 없음)
    │   │   │   ├── products/[id]/  # 상품 상세
    │   │   │   ├── login/, forgot-password/, reset-password/
    │   │   │   ├── my-page/      # 장바구니(배송비 포함 요약), 최근 주문 1건
    │   │   │   ├── order-history/  # 전체 주문내역 (검색 + 상태 필터)
    │   │   │   ├── wishlist/     # 찜한 상품 목록
    │   │   │   ├── payments/card/success/, payments/card/fail/  # 카드 결제위젯 리다이렉트 처리
    │   │   │   ├── guest-order/, guest-order-lookup/  # 비회원 주문/조회
    │   │   │   └── terms/, privacy/, refund-policy/   # 법적 고지 페이지
    │   │   │
    │   │   └── (admin)/          # 관리자 백오피스 (모바일에서는 상단 탭 형태로 전환)
    │   │       ├── dashboard/    # 매출/이익 추이(기간별 환불 통계 포함), 상품별·카테고리별 매출
    │   │       │                  # 랭킹, 주문 현황, 재고부족 카드
    │   │       ├── inventory/    # 상품/옵션/재고 관리, 페이지네이션, 재고 입출고 이력
    │   │       ├── orders/       # 주문/결제 관리, 상태 필터·정렬, 엑셀 내보내기
    │   │       ├── coupons/      # 쿠폰 생성/사용현황/중지-재개
    │   │       └── users/        # 회원 권한 관리
    │   │
    │   ├── components/           # header, footer, product-card, product-image(깨진 이미지 대체),
    │   │                          # product-reviews, add-to-cart-button, deposit-info(입금 계좌 안내),
    │   │                          # purchase-protection-notice(에스크로 미가입 고지), pagination(공용) 등
    │   ├── lib/                  # api-client(401 자동 재로그인 리다이렉트), products, order-status(한글 라벨),
    │   │                          # daum-postcode(주소검색), toss-payments(카드 결제창 연동), bank-account, constants
    │   └── store/                # Zustand: auth-store, cart-store(hydration 안전 처리)
    │
    ├── jest.config.js, jest.setup.ts   # 프론트엔드 단위 테스트 설정
    ├── Dockerfile
    └── package.json
```
