import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  MinLength,
} from 'class-validator';
import { CouponDiscountType } from '../domain/coupon-discount-type.enum';

export class CreateCouponDto {
  @IsString()
  @MinLength(3, { message: '쿠폰 코드는 3자 이상이어야 합니다.' })
  @Matches(/^[A-Za-z0-9-]+$/, { message: '쿠폰 코드는 영문/숫자/하이픈만 사용할 수 있습니다.' })
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(CouponDiscountType, { message: '할인 유형은 PERCENTAGE 또는 FIXED_AMOUNT여야 합니다.' })
  discountType: CouponDiscountType;

  @IsNumber({}, { message: '할인 값을 숫자로 입력해주세요.' })
  @Min(1, { message: '할인 값은 1 이상이어야 합니다.' })
  discountValue: number;

  @IsOptional()
  @IsNumber({}, { message: '최대 할인 금액을 숫자로 입력해주세요.' })
  @Min(0)
  maxDiscountAmount?: number;

  @IsOptional()
  @IsNumber({}, { message: '최소 주문금액을 숫자로 입력해주세요.' })
  @Min(0)
  minOrderAmount?: number;

  @IsOptional()
  @IsDateString({}, { message: '시작일은 날짜 형식(YYYY-MM-DD)이어야 합니다.' })
  validFrom?: string;

  @IsOptional()
  @IsDateString({}, { message: '종료일은 날짜 형식(YYYY-MM-DD)이어야 합니다.' })
  validUntil?: string;

  @IsOptional()
  @IsInt({ message: '사용 한도는 정수로 입력해주세요.' })
  @Min(1)
  usageLimit?: number;

  @IsOptional()
  @IsInt({ message: '1인당 사용 한도는 정수로 입력해주세요.' })
  @Min(1)
  perUserLimit?: number;
}
