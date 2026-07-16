import { IsInt, IsNumber, IsString, Min, MinLength } from 'class-validator';

export class CreateProductOptionDto {
  @IsString()
  @MinLength(1, { message: '옵션명을 입력해주세요. (예: 1kg, 10개입)' })
  name: string;

  @IsNumber({}, { message: '옵션 판매가를 숫자로 입력해주세요.' })
  @Min(0, { message: '옵션 판매가는 0 이상이어야 합니다.' })
  price: number;

  @IsInt({ message: '옵션 재고는 정수로 입력해주세요.' })
  @Min(0, { message: '옵션 재고는 0 이상이어야 합니다.' })
  stock: number;
}
