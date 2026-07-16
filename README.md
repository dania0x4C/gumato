# 규마토 (Gumato)

산지 농가에서 소비자에게 바로 배송하는 신선 농산물 직거래 커머스 플랫폼입니다.

## 주요 기능

- **상품**: 목록/검색/페이지네이션, 무게·수량 옵션(예: 1kg/3kg), 원산지 표시, S3 이미지 업로드, 재고 부족 임계치 알림
- **주문/결제**: 회원·비회원(주문번호 조회) 주문, 무통장입금 + 입금기한(24시간) 자동취소, 결제 Strategy 패턴(카드/토스/카카오페이는 실연동 전 스텁), 재고 차감/복구 원자성 보장(비관적 락 + 트랜잭션)
- **배송**: 관리자 배송 등록(송장번호), 주문 상태 이력 추적
- **리뷰**: 배송완료 구매자만 작성 가능, 본인 리뷰 삭제
- **회원**: 회원가입/로그인(JWT), 비밀번호 재설정(토큰 해시 저장, 1회용), 관리자 권한 승인제
- **관리자**: 상품/재고/옵션 관리, 주문·결제 관리, 회원 권한 관리, 활동 감사로그
- **법적 요건**: 이용약관/개인정보처리방침/청약철회(환불정책) placeholder 페이지, 회원가입·주문 시 동의 절차, 사업자정보 표시
- **운영**: 헬스체크 엔드포인트 + 도커 헬스체크, Helmet 보안 헤더, Rate limiting, SEO(sitemap/robots/메타태그)

## 기술 스택

- **Backend**: NestJS, TypeORM, MySQL, Redis, JWT(Passport), class-validator
- **Frontend**: Next.js(App Router), Tailwind CSS, Zustand
- **Infra**: Docker Compose, GitHub Actions CI/CD

## 로컬 실행

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up -d --build
```

- Frontend: http://localhost:3001
- Backend API: http://localhost:3000
- Health check: http://localhost:3000/api/health

## 파일 구조

```text
gumato/
├── docker-compose.yml            # MySQL, Redis, Backend, Frontend 컨테이너 관리 (헬스체크 포함)
├── .github/workflows/ci.yml      # 빌드/린트/테스트/도커 이미지 푸시 CI/CD
│
├── backend/                      # NestJS API 서버
│   ├── src/
│   │   ├── main.ts               # Helmet, CORS, ValidationPipe, 전역 예외 필터
│   │   ├── app.module.ts
│   │   │
│   │   ├── core/                 # 컨텍스트에 종속되지 않는 공통 인프라
│   │   │   ├── config/           # app/db/jwt/bank/admin/order/storage/inventory 환경설정
│   │   │   ├── decorators/       # @Roles, @CurrentUser
│   │   │   ├── guards/           # JwtAuthGuard, RolesGuard
│   │   │   ├── filters/          # 전역 HTTP 예외 필터
│   │   │   ├── health/           # GET /api/health (DB 연결 확인, 도커 헬스체크용)
│   │   │   ├── notification/     # SMS/카카오톡 알림 인터페이스 (현재 콘솔 로그 스텁)
│   │   │   ├── storage/          # S3 presigned URL 업로드 인터페이스
│   │   │   └── validators/       # 한국 휴대폰번호 정규식 등
│   │   │
│   │   └── contexts/             # DDD 바운디드 컨텍스트
│   │       ├── user/             # 회원가입/로그인/비밀번호 재설정/권한 관리
│   │       ├── product/          # 상품, 상품 옵션(무게/수량), 이미지 업로드
│   │       ├── order/            # 주문, 배송, 입금기한 자동만료, 재고 락
│   │       ├── payment/          # 결제 (Strategy 패턴: 무통장입금 실동작 / 카드·토스·카카오페이 스텁)
│   │       ├── review/           # 상품 리뷰 (구매 인증 기반)
│   │       └── audit-log/        # 관리자 활동 감사로그
│   │
│   ├── test/                     # e2e 테스트
│   ├── Dockerfile
│   └── package.json              # 각 기능 옆에 *.spec.ts 단위테스트 동반
│
└── frontend/                     # Next.js 웹 클라이언트
    ├── src/
    │   ├── app/
    │   │   ├── sitemap.ts        # /sitemap.xml (상품 목록 동적 포함)
    │   │   ├── robots.ts         # /robots.txt
    │   │   │
    │   │   ├── (shop)/           # 고객용 쇼핑몰 화면
    │   │   │   ├── page.tsx, products/            # 홈, 상품 목록/상세
    │   │   │   ├── login/, forgot-password/, reset-password/
    │   │   │   ├── my-page/      # 장바구니, 주문내역(상품 항목 포함)
    │   │   │   ├── guest-order/, guest-order-lookup/  # 비회원 주문/조회
    │   │   │   └── terms/, privacy/, refund-policy/   # 법적 고지 페이지
    │   │   │
    │   │   └── (admin)/          # 관리자 백오피스
    │   │       ├── dashboard/, inventory/, orders/, users/
    │   │
    │   ├── components/           # header, footer, product-card, product-reviews, add-to-cart-button 등
    │   ├── lib/                  # api-client, products, daum-postcode(주소검색), constants
    │   └── store/                # Zustand: auth-store, cart-store
    │
    ├── Dockerfile
    └── package.json
```
