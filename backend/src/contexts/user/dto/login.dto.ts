import { IsEmail, IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { NormalizeEmail } from '../../../core/validators/string-normalizers';

export class LoginDto {
  @NormalizeEmail()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254, { message: '이메일이 너무 깁니다.' })
  email: string;

  // 로그인에는 가입 시 비밀번호 정책을 적용하지 않습니다(정책 도입 전 가입자 보호).
  // 다만 비정상적으로 긴 입력은 해싱 전에 거절합니다.
  @IsString()
  @IsNotEmpty({ message: '비밀번호를 입력해주세요.' })
  @MaxLength(128, { message: '비밀번호가 너무 깁니다.' })
  password: string;
}
