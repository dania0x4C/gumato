```text
farm-commerce-platform/
├── docker-compose.yml           # MySQL, Redis, App 컨테이너 일괄 관리
├── README.md                    # 프로젝트 문서
│
├── backend/                     # 🚀 NestJS API Server
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── core/                # 공통 가드, 인터셉터, 전역 설정
│   │   │   ├── config/          # AWS, DB, SMS API 설정
│   │   │   ├── decorators/      # @Roles, @CurrentUser 등
│   │   │   └── guards/          # JwtAuthGuard, RolesGuard
│   │   │
│   │   └── contexts/            # 📦 Bounded Contexts (DDD)
│   │       ├── user/            # 회원, 비회원, 권한 관리
│   │       ├── product/         # 농산물, 카테고리, 리뷰
│   │       ├── order/           # 주문, 장바구니, 배송 추적
│   │       └── payment/         # 결제 (Strategy 패턴 핵심)
│   │           ├── presentation/
│   │           │   ├── public/  # 고객 결제 요청 API
│   │           │   └── admin/   # 관리자 정산/입금 확인 API
│   │           ├── application/
│   │           ├── domain/      # payment-strategy.interface.ts
│   │           └── infrastructure/
│   │               └── strategies/ # bank-transfer.strategy.ts
│   │
│   ├── test/                    # 단위/통합 테스트
│   ├── Dockerfile
│   └── package.json
│
└── frontend/                    # 🎨 Next.js Web Client
    ├── src/
    │   ├── app/                 # Next.js App Router (Route Groups 활용)
    │   │   ├── (shop)/          # 🛒 고객용 쇼핑몰 화면 (Header/Footer 포함)
    │   │   │   ├── page.tsx     # 메인 큐레이션
    │   │   │   ├── products/    # 상품 상세
    │   │   │   └── my-page/     # 주문 내역/배송 조회
    │   │   │
    │   │   └── (admin)/         # 🛠️ 백오피스 (Sidebar 레이아웃)
    │   │       ├── layout.tsx   # 관리자 전용 레이아웃
    │   │       ├── dashboard/   # 매출 통계
    │   │       ├── inventory/   # 상품/재고 관리
    │   │       └── orders/      # 무통장 입금 확인 및 배송 처리
    │   │
    │   ├── components/          # 공통 UI 컴포넌트 (Shadcn/UI 추천)
    │   ├── lib/                 # api-client, utils, constants
    │   └── store/               # Zustand (Cart, Auth 상태)
    │
    ├── Dockerfile
    ├── tailwind.config.ts
    └── package.json
```