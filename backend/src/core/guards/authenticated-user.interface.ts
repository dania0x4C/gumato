import { UserRole } from '../../contexts/user/domain/user-role.enum';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: UserRole;
}

// JWT payload입니다. pwv(비밀번호 버전)는 비밀번호 변경 시 기존 토큰을 무효화하는 데 쓰며,
// 이 기능 도입 전에 발급된 토큰에는 없을 수 있어 선택 필드입니다.
export interface JwtPayload extends AuthenticatedUser {
  pwv?: string;
}
