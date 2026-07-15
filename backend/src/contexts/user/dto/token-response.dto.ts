import { UserResponseDto } from './user-response.dto';

export interface TokenResponseDto {
  accessToken: string;
  user: UserResponseDto;
}
