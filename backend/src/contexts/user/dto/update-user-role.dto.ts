import { IsEnum } from 'class-validator';
import { UserRole } from '../domain/user-role.enum';

export class UpdateUserRoleDto {
  @IsEnum(UserRole, { message: '올바르지 않은 권한 값입니다.' })
  role: UserRole;
}
