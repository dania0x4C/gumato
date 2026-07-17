import { IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateProductDto {
  @IsString()
  @MinLength(2, { message: '상품명은 2자 이상이어야 합니다.' })
  name: string;

  @IsString({ message: '상품 설명을 입력해주세요.' })
  description: string;

  @IsString({ message: '카테고리를 입력해주세요.' })
  category: string;

  // 농수산물의 원산지 표시 등에 관한 법률상 필수 표시 항목이라 선택값으로 둘 수 없습니다.
  @IsString({ message: '원산지를 입력해주세요. (농수산물 원산지 표시법상 필수 항목입니다)' })
  @MinLength(1, { message: '원산지를 입력해주세요. (농수산물 원산지 표시법상 필수 항목입니다)' })
  origin: string;

  @IsOptional()
  @IsString()
  storageMethod?: string;

  // 이름이 바뀌어 재등록하는 동일 품목이 있다면, 그 상품의 id를 지정해 매출 집계에서
  // 하나로 묶습니다 (예: "양파" 비활성화 후 "햇양파"로 재등록).
  @IsOptional()
  @IsString()
  linkFromProductId?: string;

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
