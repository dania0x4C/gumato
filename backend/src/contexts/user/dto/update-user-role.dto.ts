import { IsEnum } from 'class-validator';
import { UserRole } from '../domain/user-role.enum';

export class UpdateUserRoleDto {
  @IsEnum(UserRole)
  role: UserRole;
}
