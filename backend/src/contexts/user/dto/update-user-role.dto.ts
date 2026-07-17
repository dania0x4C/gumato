import { IsEnum, IsOptional, IsString } from 'class-validator';
import { UserRole } from '../domain/user-role.enum';

export class UpdateUserRoleDto {
  @IsEnum(UserRole, { message: '올바르지 않은 권한 값입니다.' })
  role: UserRole;

  // 관리자 권한 부여(role === ADMIN) 시에만 필수입니다. 관리자로 변경하는 본인의
  // 비밀번호를 다시 확인해, 자리를 비운 세션이 도용되어 임의로 관리자를 늘리는 것을 막습니다.
  @IsOptional()
  @IsString()
  currentPassword?: string;
}
