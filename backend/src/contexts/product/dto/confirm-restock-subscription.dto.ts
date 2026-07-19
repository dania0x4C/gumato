import { IsNotEmpty, IsString } from 'class-validator';

export class ConfirmRestockSubscriptionDto {
  @IsString()
  @IsNotEmpty({ message: '유효하지 않은 링크입니다.' })
  token: string;
}
