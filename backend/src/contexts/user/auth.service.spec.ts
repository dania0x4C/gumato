import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { AuthService } from './auth.service';
import { toPasswordVersion } from './password-version.util';
import { UserService } from './user.service';
import { User } from './domain/user.entity';
import { UserRole } from './domain/user-role.enum';
import { EmailService } from '../../core/email/email.interface';

// bcrypt는 네이티브 바인딩이라 jest.spyOn으로 직접 스파이할 수 없어,
// 실제 구현을 감싸는 jest.fn으로 교체해 호출 여부를 검증할 수 있게 합니다.
jest.mock('bcrypt', () => {
  const actual = jest.requireActual('bcrypt');
  return { ...actual, compare: jest.fn(actual.compare) };
});

describe('AuthService', () => {
  let userService: jest.Mocked<
    Pick<
      UserService,
      | 'create'
      | 'findByEmail'
      | 'findByEmailForLogin'
      | 'setPasswordResetToken'
      | 'findByValidResetTokenHash'
      | 'resetPassword'
    >
  >;
  let jwtService: jest.Mocked<Pick<JwtService, 'sign' | 'decode'>>;
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let emailService: jest.Mocked<EmailService>;
  let service: AuthService;

  beforeEach(() => {
    userService = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findByEmailForLogin: jest.fn(),
      setPasswordResetToken: jest.fn(),
      findByValidResetTokenHash: jest.fn(),
      resetPassword: jest.fn(),
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('signed-jwt-token'),
      // exp를 1일 뒤로 둬서 issueToken이 계산하는 cookieMaxAgeMs가 항상 양수가 되게 합니다.
      decode: jest.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60 }),
    };
    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'app.frontendUrl') return 'http://localhost:3001';
        if (key === 'admin.adminEmails') return [];
        if (key === 'admin.adminBootstrapToken') return '';
        return [];
      }),
    };
    emailService = { send: jest.fn().mockResolvedValue(undefined) };

    service = new AuthService(
      userService as unknown as UserService,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      emailService,
    );
  });

  describe('register', () => {
    const mockAdminConfig = (adminEmails: string[], adminBootstrapToken: string): void => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'app.frontendUrl') return 'http://localhost:3001';
        if (key === 'admin.adminEmails') return adminEmails;
        if (key === 'admin.adminBootstrapToken') return adminBootstrapToken;
        return [];
      });
    };

    it('ADMIN_EMAILS에 포함되지 않은 이메일은 CUSTOMER로 가입된다', async () => {
      mockAdminConfig(['admin@example.com'], 'bootstrap-secret');
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        name: '홍길동',
        role: UserRole.CUSTOMER,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'customer@example.com',
        password: 'password123',
        name: '홍길동',
      });

      expect(userService.create).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        '홍길동',
        UserRole.CUSTOMER,
      );
    });

    it('ADMIN_EMAILS에 포함돼도 부트스트랩 토큰이 일치하지 않으면 CUSTOMER로 가입된다 (이메일 선점 방지)', async () => {
      mockAdminConfig(['admin@example.com'], 'bootstrap-secret');
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'admin@example.com',
        name: '공격자',
        role: UserRole.CUSTOMER,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'admin@example.com',
        password: 'password123',
        name: '공격자',
      });

      expect(userService.create).toHaveBeenCalledWith(
        'admin@example.com',
        expect.any(String),
        '공격자',
        UserRole.CUSTOMER,
      );
    });

    it('서버에 부트스트랩 토큰이 설정되지 않았으면 ADMIN_EMAILS와 일치해도 항상 CUSTOMER로 가입된다', async () => {
      mockAdminConfig(['admin@example.com'], '');
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'admin@example.com',
        name: '관리자',
        role: UserRole.CUSTOMER,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'admin@example.com',
        password: 'password123',
        name: '관리자',
        adminBootstrapToken: '',
      });

      expect(userService.create).toHaveBeenCalledWith(
        'admin@example.com',
        expect.any(String),
        '관리자',
        UserRole.CUSTOMER,
      );
    });

    it('ADMIN_EMAILS와 부트스트랩 토큰이 모두 일치하면(대소문자 무관 이메일) ADMIN으로 승격된다', async () => {
      mockAdminConfig(['admin@example.com'], 'bootstrap-secret');
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'Admin@Example.com',
        name: '관리자',
        role: UserRole.ADMIN,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'Admin@Example.com',
        password: 'password123',
        name: '관리자',
        adminBootstrapToken: 'bootstrap-secret',
      });

      expect(userService.create).toHaveBeenCalledWith(
        'Admin@Example.com',
        expect.any(String),
        '관리자',
        UserRole.ADMIN,
      );
    });

    it('비밀번호는 평문이 아닌 해시로 저장을 위임한다', async () => {
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        name: '홍길동',
        role: UserRole.CUSTOMER,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'customer@example.com',
        password: 'plain-password',
        name: '홍길동',
      });

      const [, passwordHash] = userService.create.mock.calls[0];
      expect(passwordHash).not.toBe('plain-password');
      expect(await bcrypt.compare('plain-password', passwordHash)).toBe(true);
    });

    it('발급하는 토큰에 비밀번호 버전(pwv)을 담아, 비밀번호가 바뀌면 기존 토큰이 무효화되게 한다', async () => {
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'new@example.com',
        name: '홍길동',
        role: UserRole.CUSTOMER,
      } as User);

      await service.register({
        agreedToTerms: true,
        email: 'new@example.com',
        password: 'abcd1234',
        name: '홍길동',
      });

      const hashedPassword = (userService.create as jest.Mock).mock.calls[0][1] as string;
      expect(jwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ pwv: toPasswordVersion(hashedPassword) }),
      );
    });

    it('가입 성공 시 JWT와 사용자 정보를 반환한다', async () => {
      userService.create.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        name: '홍길동',
        role: UserRole.CUSTOMER,
      } as User);

      const result = await service.register({
        agreedToTerms: true,
        email: 'customer@example.com',
        password: 'password123',
        name: '홍길동',
      });

      expect(result.accessToken).toBe('signed-jwt-token');
      expect(result.user.email).toBe('customer@example.com');
      expect(result.cookieMaxAgeMs).toBeGreaterThan(0);
    });
  });

  describe('login', () => {
    it('존재하지 않는 이메일이면 일반적인 오류 메시지로 거부한다', async () => {
      userService.findByEmailForLogin.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@example.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('존재하지 않는 이메일이어도 응답 시간 차이로 가입 여부가 드러나지 않도록 bcrypt 비교를 동일하게 실행한다', async () => {
      userService.findByEmailForLogin.mockResolvedValue(null);
      (bcrypt.compare as jest.Mock).mockClear();

      await expect(service.login({ email: 'nobody@example.com', password: 'x' })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(bcrypt.compare).toHaveBeenCalledWith('x', expect.any(String));
    });

    it('비밀번호가 틀리면 (이메일 존재 여부와 구분 없이) 동일한 오류로 거부한다', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      userService.findByEmailForLogin.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        passwordHash,
        role: UserRole.CUSTOMER,
      } as User);

      await expect(
        service.login({ email: 'customer@example.com', password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('이메일과 비밀번호가 모두 맞으면 JWT를 발급한다', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      userService.findByEmailForLogin.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        passwordHash,
        role: UserRole.CUSTOMER,
      } as User);

      const result = await service.login({
        email: 'customer@example.com',
        password: 'correct-password',
      });

      expect(result.accessToken).toBe('signed-jwt-token');
      expect(jwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', role: UserRole.CUSTOMER }),
      );
    });

    it('토큰 디코딩에 실패해도(exp 없음) 쿠키 만료를 기본값으로 채워 로그인 자체는 계속 성공한다', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      userService.findByEmailForLogin.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
        passwordHash,
        role: UserRole.CUSTOMER,
      } as User);
      jwtService.decode.mockReturnValue(null);

      const result = await service.login({
        email: 'customer@example.com',
        password: 'correct-password',
      });

      expect(result.cookieMaxAgeMs).toBe(24 * 60 * 60 * 1000);
    });
  });

  describe('forgotPassword', () => {
    it('가입된 이메일이면 재설정 토큰을 저장하고 알림을 발송한다', async () => {
      userService.setPasswordResetToken.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
      } as User);

      await service.forgotPassword({ email: 'customer@example.com' });

      expect(userService.setPasswordResetToken).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        expect.any(Date),
      );
      expect(emailService.send).toHaveBeenCalledWith(
        'customer@example.com',
        expect.any(String),
        expect.stringContaining('http://localhost:3001/reset-password?token='),
      );
    });

    it('가입되지 않은 이메일이어도 존재 여부를 알 수 없도록 동일한 메시지를 반환한다', async () => {
      userService.setPasswordResetToken.mockResolvedValue(null);

      const result = await service.forgotPassword({ email: 'nobody@example.com' });

      expect(result.message).toBe(
        '입력하신 이메일로 가입된 계정이 있다면 재설정 링크를 보내드렸습니다.',
      );
      expect(emailService.send).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('유효하지 않거나 만료된 토큰이면 예외를 던진다', async () => {
      userService.findByValidResetTokenHash.mockResolvedValue(null);

      await expect(
        service.resetPassword({ token: 'invalid-token', newPassword: 'new-password123' }),
      ).rejects.toThrow(BadRequestException);
      expect(userService.resetPassword).not.toHaveBeenCalled();
    });

    it('유효한 토큰이면 토큰을 해시해서 조회하고 새 비밀번호 해시로 갱신한다', async () => {
      userService.findByValidResetTokenHash.mockResolvedValue({ id: 'user-1' } as User);

      await service.resetPassword({ token: 'raw-token', newPassword: 'new-password123' });

      const expectedHash = createHash('sha256').update('raw-token').digest('hex');
      expect(userService.findByValidResetTokenHash).toHaveBeenCalledWith(expectedHash);

      const [userId, passwordHash] = userService.resetPassword.mock.calls[0];
      expect(userId).toBe('user-1');
      expect(await bcrypt.compare('new-password123', passwordHash)).toBe(true);
    });
  });
});
