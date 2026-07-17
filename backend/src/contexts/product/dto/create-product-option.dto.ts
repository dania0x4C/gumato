import { IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateProductOptionDto {
  @IsString()
  @MinLength(1, { message: '옵션명을 입력해주세요. (예: 1kg, 10개입)' })
  name: string;

  @IsNumber({}, { message: '옵션 판매가를 숫자로 입력해주세요.' })
  @Min(0, { message: '옵션 판매가는 0 이상이어야 합니다.' })
  price: number;

  // 비워두면 상품의 기본 원가를 그대로 씁니다. 무게가 다른 옵션은 원가도 비례해서
  // 다르므로, 정확한 마진 집계가 필요하면 입력해주세요.
  @IsOptional()
  @IsNumber({}, { message: '옵션 원가를 숫자로 입력해주세요.' })
  @Min(0, { message: '옵션 원가는 0 이상이어야 합니다.' })
  costPrice?: number;

  @IsInt({ message: '옵션 재고는 정수로 입력해주세요.' })
  @Min(0, { message: '옵션 재고는 0 이상이어야 합니다.' })
  stock: number;
}
