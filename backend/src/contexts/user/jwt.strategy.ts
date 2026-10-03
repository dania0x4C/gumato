import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { AuthenticatedUser, JwtPayload } from '../../core/guards/authenticated-user.interface';
import { UserService } from './user.service';
import { ACCESS_TOKEN_COOKIE_NAME } from './auth-cookie.util';
import { toPasswordVersion } from './password-version.util';

// 프론트엔드는 이제 httpOnly 쿠키로 토큰을 보내지만(XSS로 JS가 직접 읽을 수 없게),
// Authorization 헤더도 함께 지원해 API를 직접 호출하는 다른 클라이언트(관리 스크립트,
// 향후 모바일 앱 등)나 curl 기반 점검이 계속 동작하도록 남겨둡니다.
export const cookieExtractor = (req: Request): string | null => {
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  return cookies?.[ACCESS_TOKEN_COOKIE_NAME] ?? null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userService: UserService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.secret') ?? 'change-me',
      // 알고리즘을 명시적으로 고정하지 않으면 토큰의 alg 헤더를 신뢰하게 되어
      // 알고리즘 혼동 공격(algorithm confusion)에 노출될 수 있습니다.
      algorithms: ['HS256'],
    });
  }

  // 토큰의 role은 로그인 시점 값이 그대로 박제되어 있으므로, 매 요청마다 최신 권한을
  // DB에서 다시 확인합니다. 그렇지 않으면 관리자 권한을 회수해도 기존 토큰이
  // 만료될 때까지(최대 JWT_EXPIRES_IN) 계속 관리자로 동작하는 보안 문제가 생깁니다.
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.userService.findByIdForAuth(payload.userId);
    if (!user) {
      throw new UnauthorizedException('존재하지 않는 계정입니다.');
    }
    // 비밀번호가 바뀐 뒤(재설정 등)에는 그 전에 발급된 토큰을 거절합니다. 탈취된 세션이
    // 비밀번호를 바꾼 뒤에도 토큰 만료(JWT_EXPIRES_IN)까지 살아있지 않게 하기 위함입니다.
    // pwv가 없는 토큰은 이 기능 도입 전에 발급된 것이라, 배포 직후 전원이 로그아웃되지
    // 않도록 만료될 때까지만 그대로 허용합니다.
    if (payload.pwv && payload.pwv !== toPasswordVersion(user.passwordHash)) {
      throw new UnauthorizedException('비밀번호가 변경되어 다시 로그인해주세요.');
    }
    return { userId: user.id, email: user.email, role: user.role };
  }
}
