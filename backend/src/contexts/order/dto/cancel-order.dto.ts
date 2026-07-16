import { IsString, MinLength } from 'class-validator';

export class CancelOrderDto {
  @IsString({ message: '취소 사유를 입력해주세요.' })
  @MinLength(2, { message: '취소 사유는 2자 이상 입력해주세요.' })
  reason: string;
}
