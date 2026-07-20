import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateAppSettingsDto {
  @IsOptional()
  @IsInt({ message: '배송비는 정수로 입력해주세요.' })
  @Min(0, { message: '배송비는 0 이상이어야 합니다.' })
  shippingFee?: number;

  @IsOptional()
  @IsInt({ message: '무료배송 기준 금액은 정수로 입력해주세요.' })
  @Min(0, { message: '무료배송 기준 금액은 0 이상이어야 합니다.' })
  freeShippingThreshold?: number;

  @IsOptional()
  @IsInt({ message: '재고 임계치는 정수로 입력해주세요.' })
  @Min(0, { message: '재고 임계치는 0 이상이어야 합니다.' })
  lowStockThreshold?: number;
}
