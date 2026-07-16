import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { UserService } from './user.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { TokenResponseDto } from './dto/token-response.dto';
import { toUserResponseDto } from './dto/user-response.dto';
import { User } from './domain/user.entity';
import { UserRole } from './domain/user-role.enum';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../core/notification/notification.interface';

const PASSWORD_SALT_ROUNDS = 10;
const RESET_TOKEN_EXPIRY_MINUTES = 30;

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  async register(dto: RegisterDto): Promise<TokenResponseDto> {
    const passwordHash = await bcrypt.hash(dto.password, PASSWORD_SALT_ROUNDS);
    const adminEmails = this.configService.get<string[]>('admin.adminEmails') ?? [];
    const role = adminEmails.includes(dto.email.toLowerCase()) ? UserRole.ADMIN : UserRole.CUSTOMER;
    const user = await this.userService.create(dto.email, passwordHash, dto.name, role);
    return this.issueToken(user);
  }

  async login(dto: LoginDto): Promise<TokenResponseDto> {
    const user = await this.userService.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }

    return this.issueToken(user);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);

    const user = await this.userService.setPasswordResetToken(dto.email, tokenHash, expiresAt);
    // 가입 여부를 노출하지 않도록, 실제로 발송했는지와 무관하게 항상 같은 응답을 반환합니다.
    if (user) {
      const frontendUrl = this.configService.get<string>('app.frontendUrl');
      const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;
      void this.notificationService
        .send(
          user.email,
          `[Gumato] 비밀번호 재설정 링크입니다 (${RESET_TOKEN_EXPIRY_MINUTES}분간 유효): ${resetUrl}`,
        )
        .catch(() => undefined);
    }

    return { message: '입력하신 이메일로 가입된 계정이 있다면 재설정 링크를 보내드렸습니다.' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const tokenHash = this.hashToken(dto.token);
    const user = await this.userService.findByValidResetTokenHash(tokenHash);
    if (!user) {
      throw new BadRequestException('유효하지 않거나 만료된 재설정 요청입니다.');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, PASSWORD_SALT_ROUNDS);
    await this.userService.resetPassword(user.id, passwordHash);

    return { message: '비밀번호가 재설정되었습니다.' };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private issueToken(user: User): TokenResponseDto {
    const payload: AuthenticatedUser = { userId: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: toUserResponseDto(user),
    };
  }
}
