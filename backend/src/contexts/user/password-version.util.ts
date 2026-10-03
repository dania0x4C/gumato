import { createHash } from 'crypto';

// 비밀번호가 바뀌면 그 전에 발급된 로그인 토큰을 무효화하기 위한 "비밀번호 버전"입니다.
// 별도 컬럼(passwordChangedAt 등)을 추가하는 대신 현재 비밀번호 해시에서 파생합니다 —
// 비밀번호가 바뀌면 bcrypt 해시(솔트 포함)가 반드시 바뀌므로 이 값도 바뀌고, 스키마 변경이
// 없어 운영 DB 작업이 필요 없습니다. 토큰에 bcrypt 해시 자체를 넣지 않도록 SHA-256으로 한 번
// 더 감싸고 앞 16자만 씁니다(비교용 식별자일 뿐이라 충돌 저항성은 이 정도로 충분합니다).
export const toPasswordVersion = (passwordHash: string): string =>
  createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
