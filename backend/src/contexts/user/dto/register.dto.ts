import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  email: string;

  @IsString()
  @MinLength(8, { message: '비밀번호는 8자 이상이어야 합니다.' })
  password: string;

  @IsString()
  @MinLength(2, { message: '이름은 2자 이상이어야 합니다.' })
  name: string;

  // ADMIN_EMAILS 화이트리스트에 해당하는 이메일이라도, 이 값이 서버의
  // ADMIN_BOOTSTRAP_TOKEN과 일치해야만 가입 즉시 관리자로 승격됩니다.
  @IsOptional()
  @IsString()
  adminBootstrapToken?: string;
}
