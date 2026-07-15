export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000';
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? 'Gumato';

// 서버 컴포넌트(컨테이너 내부)에서만 사용: 브라우저가 아닌 서버 간 통신이므로
// docker-compose 서비스명(API_BASE_URL)을 우선하고, 없으면 공개 URL로 대체합니다.
export const SERVER_API_BASE_URL = process.env.API_BASE_URL ?? API_BASE_URL;
