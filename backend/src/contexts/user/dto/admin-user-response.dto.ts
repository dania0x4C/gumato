import { User } from '../domain/user.entity';
import { UserRole } from '../domain/user-role.enum';

export interface AdminUserResponseDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: Date;
}

export const toAdminUserResponseDto = (user: User): AdminUserResponseDto => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
  createdAt: user.createdAt,
});
