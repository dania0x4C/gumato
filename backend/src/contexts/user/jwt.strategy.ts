import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserService } from './user.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userService: UserService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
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
  async validate(payload: AuthenticatedUser): Promise<AuthenticatedUser> {
    const user = await this.userService.findById(payload.userId);
    if (!user) {
      throw new UnauthorizedException('존재하지 않는 계정입니다.');
    }
    return { userId: user.id, email: user.email, role: user.role };
  }
}
