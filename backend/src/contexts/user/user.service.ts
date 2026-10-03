import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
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

  // 로그인 시 비밀번호 검증에만 쓰는 조회입니다. passwordHash는 select: false라 기본
  // 조회에서 빠지므로, 필요한 이 경로에서만 명시적으로 함께 가져옵니다.
  async findByEmailForLogin(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { email },
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  // JWT 검증 전용 조회입니다. 비밀번호 변경 후 기존 토큰을 막으려면 현재 비밀번호 해시가
  // 필요한데, passwordHash는 select: false라 이 경로에서만 명시적으로 함께 가져옵니다.
  async findByIdForAuth(id: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id },
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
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

  async updateRole(
    id: string,
    role: UserRole,
    actorEmail: string,
    actorUserId: string,
    currentPassword?: string,
  ): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('사용자를 찾을 수 없습니다.');
    }

    // 관리자 권한을 새로 부여할 때는, 이 요청을 보낸 관리자 본인의 비밀번호를 다시
    // 확인합니다. 자리를 비운 사이 세션이 도용되어도 비밀번호 없이는 관리자를 늘릴 수 없습니다.
    if (role === UserRole.ADMIN) {
      if (!currentPassword) {
        throw new BadRequestException('관리자 권한을 부여하려면 비밀번호를 입력해주세요.');
      }
      // passwordHash는 select: false라 findById로는 가져올 수 없어, 여기서만 명시적으로 선택합니다.
      const actor = await this.userRepository.findOne({
        where: { id: actorUserId },
        select: { id: true, passwordHash: true },
      });
      const isPasswordValid =
        actor != null && (await bcrypt.compare(currentPassword, actor.passwordHash));
      if (!isPasswordValid) {
        throw new UnauthorizedException('비밀번호가 일치하지 않습니다.');
      }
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
