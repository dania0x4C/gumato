import { UserResponseDto } from './user-response.dto';

// AuthService 내부적으로만 쓰이는 모양입니다. accessToken/cookieMaxAgeMs는 컨트롤러가
// httpOnly 쿠키를 설정하는 데만 쓰이고, 실제 클라이언트 응답 본문에는 담기지 않습니다
// (AuthResponseDto 참고) — 로그인 응답 페이로드를 가로채는 것만으로 토큰을 얻을 수
// 없도록 하기 위함입니다.
export interface TokenResponseDto {
  accessToken: string;
  user: UserResponseDto;
  cookieMaxAgeMs: number;
}

// 실제로 클라이언트에게 반환되는 응답 본문입니다.
export interface AuthResponseDto {
  user: UserResponseDto;
}
