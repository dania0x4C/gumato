import { IsString, MaxLength, MinLength } from 'class-validator';

export class AnswerInquiryDto {
  @IsString()
  @MinLength(2, { message: '답변 내용은 2자 이상 입력해주세요.' })
  @MaxLength(2000, { message: '답변 내용은 2000자 이하여야 합니다.' })
  answer: string;
}
