import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { JwtStrategy, cookieExtractor } from './jwt.strategy';
import { UserService } from './user.service';
import { UserRole } from './domain/user-role.enum';
import { ACCESS_TOKEN_COOKIE_NAME } from './auth-cookie.util';

describe('JwtStrategy', () => {
  let userService: jest.Mocked<Pick<UserService, 'findById'>>;
  let strategy: JwtStrategy;

  beforeEach(() => {
    userService = { findById: jest.fn() };
    const configService = {
      get: jest.fn().mockReturnValue('test-secret'),
    } as unknown as ConfigService;
    strategy = new JwtStrategy(configService, userService as unknown as UserService);
  });

  it('토큰이 발급된 이후 권한이 회수됐다면, 토큰에 박제된 권한이 아니라 DB의 최신 권한을 반환한다', async () => {
    // 로그인 당시에는 ADMIN이었지만, 이후 관리자 권한이 회수되어 지금은 CUSTOMER인 상황
    userService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      role: UserRole.CUSTOMER,
    } as never);

    const result = await strategy.validate({
      userId: 'user-1',
      email: 'user@example.com',
      role: UserRole.ADMIN, // 토큰 발급 시점의(오래된) 값
    });

    expect(result.role).toBe(UserRole.CUSTOMER);
  });

  it('탈퇴 등으로 더 이상 존재하지 않는 계정의 토큰은 거부한다', async () => {
    userService.findById.mockResolvedValue(null);

    await expect(
      strategy.validate({ userId: 'ghost', email: 'ghost@example.com', role: UserRole.CUSTOMER }),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('cookieExtractor', () => {
  it('access_token 쿠키가 있으면 그 값을 반환한다', () => {
    const req = { cookies: { [ACCESS_TOKEN_COOKIE_NAME]: 'token-value' } } as unknown as Request;

    expect(cookieExtractor(req)).toBe('token-value');
  });

  it('쿠키가 없으면 null을 반환한다(Authorization 헤더 폴백으로 넘어감)', () => {
    const req = { cookies: {} } as unknown as Request;

    expect(cookieExtractor(req)).toBeNull();
  });

  it('cookie-parser 미들웨어가 적용되지 않아 req.cookies 자체가 없어도 죽지 않는다', () => {
    const req = {} as unknown as Request;

    expect(cookieExtractor(req)).toBeNull();
  });
});
