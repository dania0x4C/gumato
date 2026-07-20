import { AppSettings } from '../domain/app-settings.entity';

// 재고 임계치는 관리자 내부 운영값이라 공개 API로 내보내지 않습니다(재입고 타이밍을
// 외부에서 추정하는 데 악용될 여지를 남기지 않기 위함). 프론트 결제 전 미리보기에
// 필요한 배송비 관련 값만 공개합니다.
export interface PublicShippingSettingsResponseDto {
  shippingFee: number;
  freeShippingThreshold: number;
}

export const toPublicShippingSettingsResponseDto = (
  settings: AppSettings,
): PublicShippingSettingsResponseDto => ({
  shippingFee: settings.shippingFee,
  freeShippingThreshold: settings.freeShippingThreshold,
});
