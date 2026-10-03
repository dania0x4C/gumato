import { ConfigService } from '@nestjs/config';
import { CookieOptions } from 'express';
import { isPublicDeployment } from '../../core/config/deployment.util';

export const ACCESS_TOKEN_COOKIE_NAME = 'access_token';

// XSS로 삽입된 스크립트가 localStorage/document.cookie를 읽어 토큰을 훔쳐가는 것을
// 막기 위해 httpOnly로 저장합니다. sameSite=lax는 로컬 개발(localhost:3000/3001,
// 포트만 다른 동일 사이트)과 운영(Caddy가 프론트/백엔드를 같은 도메인 아래 /api로
// 묶어 실제로는 동일 출처) 둘 다에서 쿠키가 정상적으로 오갑니다. secure는 운영
// 환경(HTTPS)에서만 켜는데, 로컬 개발은 HTTP라 secure 쿠키 자체가 저장되지 않기
// 때문입니다.
export const buildAccessTokenCookieOptions = (
  configService: ConfigService,
  maxAgeMs: number,
): CookieOptions => ({
  httpOnly: true,
  secure: isPublicDeployment(configService),
  sameSite: 'lax',
  maxAge: maxAgeMs,
  path: '/',
});

// httpOnly 쿠키는 JS로 지울 수 없으므로(document.cookie 접근 불가), 로그아웃 시
// 서버가 응답에서 즉시 만료시키는 Set-Cookie를 내려줘야 합니다. clearCookie는
// 내부적으로 maxAge 없이 과거 만료일로 같은 이름/옵션의 쿠키를 다시 내려보내는
// 방식이라, path 등 나머지 옵션은 발급 시와 반드시 같아야 브라우저가 같은
// 쿠키로 인식해 지웁니다.
export const buildClearAccessTokenCookieOptions = (
  configService: ConfigService,
): CookieOptions => ({
  httpOnly: true,
  secure: isPublicDeployment(configService),
  sameSite: 'lax',
  path: '/',
});
