import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  // 오버라이드하지 않으면 Passport 기본 영문 메시지("Unauthorized")가 그대로 응답되어
  // 앱 전체의 한글 에러 메시지 컨벤션이 깨집니다.
  handleRequest<TUser = unknown>(err: unknown, user: TUser, info: { name?: string } | null): TUser {
    if (err || !user) {
      if (info?.name === 'TokenExpiredError') {
        throw new UnauthorizedException('로그인이 만료되었습니다. 다시 로그인해주세요.');
      }
      throw new UnauthorizedException('인증이 필요합니다.');
    }
    return user;
  }
}
