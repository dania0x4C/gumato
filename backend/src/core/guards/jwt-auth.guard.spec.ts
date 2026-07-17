import { UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard.handleRequest', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    guard = new JwtAuthGuard();
  });

  it('토큰이 만료된 경우 만료 안내 메시지를 던진다', () => {
    expect(() => guard.handleRequest(null, null, { name: 'TokenExpiredError' })).toThrow(
      '로그인이 만료되었습니다. 다시 로그인해주세요.',
    );
  });

  it('토큰이 없거나 유효하지 않으면 일반 인증 필요 메시지를 던진다', () => {
    expect(() => guard.handleRequest(null, null, { name: 'JsonWebTokenError' })).toThrow(
      '인증이 필요합니다.',
    );
    expect(() => guard.handleRequest(null, null, null)).toThrow('인증이 필요합니다.');
  });

  it('Passport 자체 오류(err)가 있으면 사용자가 있어도 거부한다', () => {
    expect(() =>
      guard.handleRequest(new Error('strategy failure'), { id: 'user-1' }, null),
    ).toThrow(UnauthorizedException);
  });

  it('정상 인증된 경우 사용자 객체를 그대로 반환한다', () => {
    const user = { id: 'user-1', role: 'CUSTOMER' };

    expect(guard.handleRequest(null, user, null)).toBe(user);
  });
});
