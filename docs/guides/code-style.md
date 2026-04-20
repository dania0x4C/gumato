# 코드 스타일

## TypeScript
- export 함수에는 명시적인 반환 타입을 작성합니다.
- 외부에 공개되는 계약은 interface를 우선 사용합니다.
- default export는 사용하지 않습니다.
- 파일은 하나의 책임에 집중하도록 유지합니다.

## NestJS
- presentation, application, domain 관심사를 분리합니다.
- guard와 decorator는 core 계층에 배치합니다.
- controller는 얇게 유지하고 실제 로직은 service로 위임합니다.

## Next.js
- shop과 admin 분리를 위해 route group을 사용합니다.
- 데이터 조회 로직은 presentational component와 분리합니다.
- 공통 유틸은 frontend/src/lib에 배치합니다.

## 에러 처리
- 에러 응답 형식은 프로젝트 전반에서 일관되게 유지합니다.
- 내부 stack trace는 클라이언트에 노출하지 않습니다.

## 로깅
- 구조화된 로그를 사용합니다.
- 비밀값과 개인정보는 로그에 남기지 않습니다.
