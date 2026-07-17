import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { UserService } from './user.service';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { AdminUserResponseDto, toAdminUserResponseDto } from './dto/admin-user-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from './domain/user-role.enum';

@Controller('api/admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class UserAdminController {
  constructor(private readonly userService: UserService) {}

  @Get()
  async findAll(): Promise<AdminUserResponseDto[]> {
    const users = await this.userService.findAll();
    return users.map(toAdminUserResponseDto);
  }

  @Patch(':id/role')
  async updateRole(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
  ): Promise<AdminUserResponseDto> {
    if (id === currentUser.userId) {
      throw new BadRequestException('본인의 권한은 변경할 수 없습니다.');
    }

    const user = await this.userService.updateRole(
      id,
      dto.role,
      currentUser.email,
      currentUser.userId,
      dto.currentPassword,
    );
    return toAdminUserResponseDto(user);
  }
}
