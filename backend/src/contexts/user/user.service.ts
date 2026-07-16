import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { User } from './domain/user.entity';
import { UserRole } from './domain/user-role.enum';
import { AuditLogService } from '../audit-log/audit-log.service';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly auditLogService: AuditLogService,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  async create(email: string, passwordHash: string, name: string, role: UserRole): Promise<User> {
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException('이미 가입된 이메일입니다.');
    }

    const user = this.userRepository.create({ email, passwordHash, name, role });

    return this.userRepository.save(user);
  }

  async findAll(): Promise<User[]> {
    return this.userRepository.find({ order: { createdAt: 'DESC' } });
  }

  async updateRole(id: string, role: UserRole, actorEmail: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('사용자를 찾을 수 없습니다.');
    }

    const previousRole = user.role;
    user.role = role;
    const saved = await this.userRepository.save(user);
    await this.auditLogService.record('user.role_change', actorEmail, id, {
      email: user.email,
      previousRole,
      newRole: role,
    });
    return saved;
  }

  // 존재하지 않는 이메일이어도 null만 반환하고 예외를 던지지 않습니다.
  // (호출부인 forgotPassword가 이메일 존재 여부를 노출하지 않기 위해 항상 동일한 응답을 주기 때문)
  async setPasswordResetToken(
    email: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<User | null> {
    const user = await this.findByEmail(email);
    if (!user) {
      return null;
    }
    user.passwordResetTokenHash = tokenHash;
    user.passwordResetExpiresAt = expiresAt;
    return this.userRepository.save(user);
  }

  async findByValidResetTokenHash(tokenHash: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: MoreThan(new Date()) },
    });
  }

  // 재설정 토큰은 1회용이므로 사용 후 즉시 무효화합니다.
  async resetPassword(userId: string, passwordHash: string): Promise<void> {
    await this.userRepository.update(userId, {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    });
  }
}
