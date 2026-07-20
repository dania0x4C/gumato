import { Controller, Get } from '@nestjs/common';
import { AppSettingsService } from './app-settings.service';
import {
  PublicShippingSettingsResponseDto,
  toPublicShippingSettingsResponseDto,
} from './dto/public-shipping-settings-response.dto';

@Controller('api/settings')
export class SettingsController {
  constructor(private readonly appSettingsService: AppSettingsService) {}

  @Get()
  async get(): Promise<PublicShippingSettingsResponseDto> {
    const settings = await this.appSettingsService.get();
    return toPublicShippingSettingsResponseDto(settings);
  }
}
