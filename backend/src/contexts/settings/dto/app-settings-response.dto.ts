import { AppSettings } from '../domain/app-settings.entity';

export interface AppSettingsResponseDto {
  shippingFee: number;
  freeShippingThreshold: number;
  lowStockThreshold: number;
  updatedAt: Date;
}

export const toAppSettingsResponseDto = (settings: AppSettings): AppSettingsResponseDto => ({
  shippingFee: settings.shippingFee,
  freeShippingThreshold: settings.freeShippingThreshold,
  lowStockThreshold: settings.lowStockThreshold,
  updatedAt: settings.updatedAt,
});
