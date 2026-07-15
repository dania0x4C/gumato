import { User } from '../domain/user.entity';
import { UserRole } from '../domain/user-role.enum';

export interface UserResponseDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export const toUserResponseDto = (user: User): UserResponseDto => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
});
