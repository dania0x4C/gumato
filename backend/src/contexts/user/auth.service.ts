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
import { JwtPayload } from '../../core/guards/authenticated-user.interface';
import { EMAIL_SERVICE, EmailService } from '../../core/email/email.interface';
import { toPasswordVersion } from './password-version.util';
import * as Sentry from '@sentry/nestjs';

const PASSWORD_SALT_ROUNDS = 10;
const RESET_TOKEN_EXPIRY_MINUTES = 30;

@Injectable()
export class AuthService {
  // 존재하지 않는 이메일로 로그인 시도 시 bcrypt.compare를 건너뛰면 응답 시간 차이로
  // 가입 여부를 추측할 수 있습니다(타이밍 공격). 항상 동일한 시간이 걸리도록
  // 더미 해시를 비교 대상으로 사용합니다.
  private readonly dummyPasswordHash = bcrypt.hashSync(
    'dummy-password-for-timing-safety',
    PASSWORD_SALT_ROUNDS,
  );

  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
  ) {}

  async register(dto: RegisterDto): Promise<TokenResponseDto> {
    const passwordHash = await bcrypt.hash(dto.password, PASSWORD_SALT_ROUNDS);
    const adminEmails = this.configService.get<string[]>('admin.adminEmails') ?? [];
    const bootstrapToken = this.configService.get<string>('admin.adminBootstrapToken');
    const isAdminEmail = adminEmails.includes(dto.email.toLowerCase());
    // ADMIN_EMAILS에 있다는 것만으로는 그 메일함을 실제로 소유했다는 증거가 되지 않습니다
    // (사업자 정보 등 공개된 곳에서 이메일 주소만 알아내 진짜 관리자보다 먼저 가입해버리는
    // 선점 공격이 가능). 서버에만 있는 ADMIN_BOOTSTRAP_TOKEN까지 함께 보내야 즉시
    // 관리자로 승격되고, 그렇지 않으면 일반 회원으로 가입한 뒤 기존 관리자가 승격시켜야
    // 합니다(UserService.updateRole, 관리자 본인 비밀번호 재확인 필요).
    const role =
      isAdminEmail && !!bootstrapToken && dto.adminBootstrapToken === bootstrapToken
        ? UserRole.ADMIN
        : UserRole.CUSTOMER;
    const user = await this.userService.create(dto.email, passwordHash, dto.name, role);
    return this.issueToken(user, passwordHash);
  }

  async login(dto: LoginDto): Promise<TokenResponseDto> {
    const user = await this.userService.findByEmailForLogin(dto.email);
    // 사용자가 없어도 동일하게 bcrypt.compare를 실행해 응답 시간을 일정하게 맞춥니다.
    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? this.dummyPasswordHash,
    );

    if (!user || !isPasswordValid) {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }

    return this.issueToken(user, user.passwordHash);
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
      void this.emailService
        .send(
          user.email,
          '[Gumato] 비밀번호 재설정 안내',
          `비밀번호 재설정 링크입니다 (${RESET_TOKEN_EXPIRY_MINUTES}분간 유효): ${resetUrl}`,
        )
        .catch((error) => Sentry.captureException(error));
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

  // passwordHash를 따로 받는 이유: User.passwordHash는 select: false라 조회 경로에 따라
  // 엔티티에 없을 수 있어서, 호출하는 쪽이 확실히 알고 있는 현재 해시를 넘기게 합니다.
  private issueToken(user: User, passwordHash: string): TokenResponseDto {
    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      pwv: toPasswordVersion(passwordHash),
    };
    const accessToken = this.jwtService.sign(payload);

    // 쿠키 만료(maxAge)를 JWT_EXPIRES_IN과 별도로 관리하면 둘이 어긋날 수 있어(설정을
    // 하나만 바꾸는 실수 등), 방금 발급한 토큰의 exp 클레임에서 직접 역산합니다.
    const decoded = this.jwtService.decode(accessToken) as { exp?: number } | null;
    const cookieMaxAgeMs = decoded?.exp ? decoded.exp * 1000 - Date.now() : 24 * 60 * 60 * 1000;

    return {
      accessToken,
      user: toUserResponseDto(user),
      cookieMaxAgeMs,
    };
  }
}
