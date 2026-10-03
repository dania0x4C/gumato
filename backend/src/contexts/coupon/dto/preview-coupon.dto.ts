import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { Trim } from '../../../core/validators/string-normalizers';

export class PreviewCouponDto {
  @IsString()
  @IsNotEmpty({ message: '쿠폰 코드를 입력해주세요.' })
  code: string;

  @IsInt()
  @Min(0)
  itemsAmount: number;

  // 체크아웃 화면에서 연락처를 아직 입력하지 않았을 수 있어 선택값입니다. 있으면
  // 1인당 사용 한도까지 미리보기에 반영하고, 없으면 최종 주문 시점에만 걸러집니다.
  @IsOptional()
  @Trim()
  @IsString()
  recipientPhone?: string;
}
