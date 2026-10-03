import { IsEmail, MaxLength } from 'class-validator';
import { NormalizeEmail } from '../../../core/validators/string-normalizers';

export class ForgotPasswordDto {
  @NormalizeEmail()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254, { message: '이메일이 너무 깁니다.' })
  email: string;
}
