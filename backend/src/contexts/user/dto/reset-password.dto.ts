import { IsNotEmpty, IsString } from 'class-validator';
import { IsPasswordPolicy } from '../../../core/validators/password-policy';

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty({ message: '재설정 토큰이 필요합니다.' })
  token: string;

  @IsPasswordPolicy()
  newPassword: string;
}
