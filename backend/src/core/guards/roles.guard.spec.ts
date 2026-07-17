import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { UserRole } from '../../contexts/user/domain/user-role.enum';

describe('RolesGuard', () => {
  let reflector: jest.Mocked<Pick<Reflector, 'getAllAndOverride'>>;
  let guard: RolesGuard;

  const buildContext = (user?: { role: UserRole }): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('@Roles가 지정되지 않은 라우트는 누구나 접근 가능하다', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(buildContext())).toBe(true);
  });

  it('필요한 권한 목록이 비어있으면 누구나 접근 가능하다', () => {
    reflector.getAllAndOverride.mockReturnValue([]);

    expect(guard.canActivate(buildContext({ role: UserRole.CUSTOMER }))).toBe(true);
  });

  it('인증되지 않은 요청(user 없음)은 권한이 필요한 라우트에서 거부된다', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    expect(guard.canActivate(buildContext(undefined))).toBe(false);
  });

  it('요구되는 권한과 사용자 권한이 다르면 거부된다', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    expect(guard.canActivate(buildContext({ role: UserRole.CUSTOMER }))).toBe(false);
  });

  it('사용자 권한이 요구되는 권한 목록에 포함되면 허용된다', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    expect(guard.canActivate(buildContext({ role: UserRole.ADMIN }))).toBe(true);
  });
});
