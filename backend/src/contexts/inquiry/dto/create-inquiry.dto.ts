import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateInquiryDto {
  @IsString()
  @MinLength(2, { message: '제목은 2자 이상 입력해주세요.' })
  @MaxLength(100, { message: '제목은 100자 이하여야 합니다.' })
  title: string;

  @IsString()
  @MinLength(2, { message: '문의 내용은 2자 이상 입력해주세요.' })
  @MaxLength(2000, { message: '문의 내용은 2000자 이하여야 합니다.' })
  content: string;
}
