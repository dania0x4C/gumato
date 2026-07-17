import { IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateProductDto {
  @IsString()
  @MinLength(2, { message: '상품명은 2자 이상이어야 합니다.' })
  name: string;

  @IsString({ message: '상품 설명을 입력해주세요.' })
  description: string;

  @IsString({ message: '카테고리를 입력해주세요.' })
  category: string;

  @IsOptional()
  @IsString()
  origin?: string;

  @IsOptional()
  @IsString()
  storageMethod?: string;

  @IsNumber({}, { message: '판매가를 숫자로 입력해주세요.' })
  @Min(0, { message: '판매가는 0 이상이어야 합니다.' })
  price: number;

  @IsNumber({}, { message: '원가를 숫자로 입력해주세요.' })
  @Min(0, { message: '원가는 0 이상이어야 합니다.' })
  costPrice: number;

  @IsInt({ message: '재고는 정수로 입력해주세요.' })
  @Min(0, { message: '재고는 0 이상이어야 합니다.' })
  stock: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;
}
