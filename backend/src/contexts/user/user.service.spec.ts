import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UserService } from './user.service';
import { User } from './domain/user.entity';
import { UserRole } from './domain/user-role.enum';
import { AuditLogService } from '../audit-log/audit-log.service';

jest.mock('bcrypt', () => {
  const actual = jest.requireActual('bcrypt');
  return { ...actual, compare: jest.fn(actual.compare) };
});

describe('UserService', () => {
  let userRepository: jest.Mocked<Pick<Repository<User>, 'findOne' | 'find' | 'create' | 'save'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: UserService;

  beforeEach(() => {
    userRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new UserService(
      userRepository as unknown as Repository<User>,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('create', () => {
    it('이미 가입된 이메일이면 예외를 던진다', async () => {
      userRepository.findOne.mockResolvedValue({ id: 'user-1' } as User);

      await expect(
        service.create('test@example.com', 'hash', '홍길동', UserRole.CUSTOMER),
      ).rejects.toThrow(ConflictException);
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('신규 이메일이면 사용자를 생성한다', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await service.create('test@example.com', 'hash', '홍길동', UserRole.CUSTOMER);

      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'test@example.com', role: UserRole.CUSTOMER }),
      );
    });
  });

  describe('updateRole', () => {
    it('존재하지 않는 사용자면 예외를 던진다', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateRole('missing-user', UserRole.ADMIN, 'admin@example.com', 'admin-1'),
      ).rejects.toThrow(NotFoundException);
      expect(auditLogService.record).not.toHaveBeenCalled();
    });

    it('CUSTOMER로 변경(권한 회수)할 때는 비밀번호가 없어도 처리된다', async () => {
      const user = { id: 'user-1', email: 'admin@example.com', role: UserRole.ADMIN } as User;
      userRepository.findOne.mockResolvedValue(user);

      const result = await service.updateRole(
        'user-1',
        UserRole.CUSTOMER,
        'actor@example.com',
        'admin-1',
      );

      expect(result.role).toBe(UserRole.CUSTOMER);
    });

    it('ADMIN으로 변경할 때 비밀번호가 없으면 거부한다', async () => {
      const user = { id: 'user-1', email: 'customer@example.com', role: UserRole.CUSTOMER } as User;
      userRepository.findOne.mockResolvedValue(user);

      await expect(
        service.updateRole('user-1', UserRole.ADMIN, 'admin@example.com', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      expect(auditLogService.record).not.toHaveBeenCalled();
    });

    it('ADMIN으로 변경할 때 비밀번호가 틀리면 거부한다', async () => {
      const targetUser = {
        id: 'user-1',
        email: 'customer@example.com',
        role: UserRole.CUSTOMER,
      } as User;
      const actor = {
        id: 'admin-1',
        passwordHash: await bcrypt.hash('correct-password', 4),
      } as User;
      userRepository.findOne.mockImplementation(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === 'admin-1' ? actor : targetUser),
      );

      await expect(
        service.updateRole(
          'user-1',
          UserRole.ADMIN,
          'admin@example.com',
          'admin-1',
          'wrong-password',
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(auditLogService.record).not.toHaveBeenCalled();
    });

    it('ADMIN으로 변경할 때 본인 비밀번호가 맞으면 권한을 변경하고 감사로그를 남긴다', async () => {
      const targetUser = {
        id: 'user-1',
        email: 'customer@example.com',
        role: UserRole.CUSTOMER,
      } as User;
      const actor = {
        id: 'admin-1',
        passwordHash: await bcrypt.hash('correct-password', 4),
      } as User;
      userRepository.findOne.mockImplementation(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === 'admin-1' ? actor : targetUser),
      );

      const result = await service.updateRole(
        'user-1',
        UserRole.ADMIN,
        'admin@example.com',
        'admin-1',
        'correct-password',
      );

      expect(result.role).toBe(UserRole.ADMIN);
      expect(auditLogService.record).toHaveBeenCalledWith(
        'user.role_change',
        'admin@example.com',
        'user-1',
        expect.objectContaining({
          email: 'customer@example.com',
          previousRole: UserRole.CUSTOMER,
          newRole: UserRole.ADMIN,
        }),
      );
    });
  });

  describe('setPasswordResetToken', () => {
    it('가입되지 않은 이메일이면 null을 반환하고 저장하지 않는다', async () => {
      userRepository.findOne.mockResolvedValue(null);

      const result = await service.setPasswordResetToken(
        'nobody@example.com',
        'token-hash',
        new Date(),
      );

      expect(result).toBeNull();
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('가입된 이메일이면 토큰 해시와 만료시각을 저장한다', async () => {
      const user = { id: 'user-1', email: 'customer@example.com' } as User;
      userRepository.findOne.mockResolvedValue(user);
      const expiresAt = new Date();

      await service.setPasswordResetToken('customer@example.com', 'token-hash', expiresAt);

      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          passwordResetTokenHash: 'token-hash',
          passwordResetExpiresAt: expiresAt,
        }),
      );
    });
  });

  describe('resetPassword', () => {
    it('비밀번호 해시를 갱신하고 재설정 토큰을 무효화한다', async () => {
      const update = jest.fn().mockResolvedValue(undefined);
      (userRepository as unknown as { update: jest.Mock }).update = update;

      await service.resetPassword('user-1', 'new-hash');

      expect(update).toHaveBeenCalledWith('user-1', {
        passwordHash: 'new-hash',
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      });
    });
  });
});
