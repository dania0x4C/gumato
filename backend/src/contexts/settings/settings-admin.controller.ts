import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AppSettingsService } from './app-settings.service';
import { UpdateAppSettingsDto } from './dto/update-app-settings.dto';
import { AppSettingsResponseDto, toAppSettingsResponseDto } from './dto/app-settings-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class SettingsAdminController {
  constructor(private readonly appSettingsService: AppSettingsService) {}

  @Get()
  async get(): Promise<AppSettingsResponseDto> {
    const settings = await this.appSettingsService.get();
    return toAppSettingsResponseDto(settings);
  }

  @Patch()
  async update(
    @Body() dto: UpdateAppSettingsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<AppSettingsResponseDto> {
    const settings = await this.appSettingsService.update(dto, currentUser.email);
    return toAppSettingsResponseDto(settings);
  }
}
