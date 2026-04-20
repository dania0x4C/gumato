# 개발 가이드라인

## 1. 범위
- 이 저장소는 농산물 커머스 플랫폼을 관리합니다.
- 구현은 아키텍처와 규칙을 확정한 뒤 시작합니다.

## 2. 저장소 구조
- backend: API 서버와 도메인 context를 포함합니다.
- frontend: 웹 클라이언트와 route group을 포함합니다.
- docs: 프로젝트 가이드와 표준 문서를 관리합니다.

## 3. 네이밍 규칙
- 디렉터리 이름은 kebab-case를 사용합니다.
- TypeScript 파일명은 kebab-case를 사용합니다.
- 클래스명은 PascalCase를 사용합니다.
- 변수명과 함수명은 camelCase를 사용합니다.
- 상수명은 UPPER_SNAKE_CASE를 사용합니다.

## 4. API 규칙
- 고객용 API는 /api 경로를 사용합니다.
- 관리자용 API는 /api/admin 경로를 사용합니다.
- DTO는 고객 응답과 관리자 응답을 분리합니다.
- 민감한 필드는 관리자 DTO에서만 반환합니다.

## 5. 도메인 규칙
- backend/src/contexts 하위는 context 중심 구조를 따릅니다.
- Entity, DTO, service, controller는 context 기준으로 묶습니다.
- 결제 전략은 interface-first 방식으로 설계합니다.

## 6. 포맷팅 규칙
- 저장소 루트의 Prettier 설정을 사용합니다.
- 모든 텍스트 파일은 LF 줄바꿈을 사용합니다.
- 가독성을 위해 한 줄에 하나의 statement를 유지합니다.
- import 순서는 안정적으로 유지하고 그룹화합니다.

## 7. 브랜치/커밋 규칙
- 브랜치 prefix: feat/, fix/, chore/, docs/, refactor/, test/.
- 커밋 형식: type(scope): summary.
- 하나의 커밋에는 하나의 논리적 변경만 담습니다.

## 8. 환경 변수 규칙
- 실제 .env 파일은 커밋하지 않습니다.
- .env.example 템플릿만 커밋합니다.
- 비밀값은 런타임 환경에서 주입합니다.

## 9. 리뷰 체크리스트
- 네이밍 규칙 준수 여부
- API 경로 및 권한 분리 여부
- 민감 데이터 DTO 분리 여부
- 포맷팅 일관성
- 무관한 파일 변경 여부
