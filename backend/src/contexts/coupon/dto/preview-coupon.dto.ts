import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class PreviewCouponDto {
  @IsString()
  @IsNotEmpty({ message: '쿠폰 코드를 입력해주세요.' })
  code: string;

  @IsInt()
  @Min(0)
  itemsAmount: number;
}
