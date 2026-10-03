import { ConfigService } from '@nestjs/config';

// "실제로 외부에 공개된 배포인가"를 판단합니다. 예전엔 NODE_ENV === 'production' 하나로만
// 판단했는데, 배포 가이드대로 backend/.env를 .env.example에서 복사하면 NODE_ENV가
// development로 남을 수 있습니다. 그러면 운영인데도 로그인 쿠키에 Secure가 빠지고
// JWT_SECRET 기본값 검사도 꺼지는 문제가 있어, 프론트 주소가 https인지도 함께 봅니다
// (로컬 개발은 http://localhost라 영향 없음).
// DB synchronize는 의도적으로 이 판단에 묶지 않았습니다 — 운영 스키마 반영 방식이 바뀌는
// 일이라 운영 NODE_ENV를 확인한 뒤 별도로 결정해야 합니다(docs/security-hardening.md).
export const isPublicDeployment = (configService: ConfigService): boolean =>
  configService.get<string>('app.nodeEnv') === 'production' ||
  (configService.get<string>('app.frontendUrl') ?? '').startsWith('https://');
