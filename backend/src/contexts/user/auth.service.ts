import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { UserService } from './user.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { TokenResponseDto } from './dto/token-response.dto';
import { toUserResponseDto } from './dto/user-response.dto';
import { User } from './domain/user.entity';
import { UserRole } from './domain/user-role.enum';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

const PASSWORD_SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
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

  private issueToken(user: User): TokenResponseDto {
    const payload: AuthenticatedUser = { userId: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: toUserResponseDto(user),
    };
  }
}
