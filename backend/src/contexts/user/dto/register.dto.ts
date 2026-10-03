import { Equals, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { NormalizeEmail, Trim } from '../../../core/validators/string-normalizers';
import { IsPasswordPolicy } from '../../../core/validators/password-policy';

export class RegisterDto {
  @NormalizeEmail()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254, { message: '이메일이 너무 깁니다.' })
  email: string;

  @IsPasswordPolicy()
  password: string;

  @Trim()
  @IsString()
  @MinLength(2, { message: '이름은 2자 이상이어야 합니다.' })
  @MaxLength(30, { message: '이름은 30자 이하여야 합니다.' })
  name: string;

  // 이용약관·개인정보처리방침 동의입니다. 화면 체크박스만으로는 API 직접 호출을 막을 수
  // 없어, 서버도 동의가 명시된 가입만 받습니다(개인정보 수집 동의 없이 계정이 생기지 않게).
  @Equals(true, { message: '이용약관 및 개인정보처리방침에 동의해주세요.' })
  agreedToTerms: boolean;

  @IsOptional()
  @IsString()
  adminBootstrapToken?: string;
}
