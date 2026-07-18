import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class CardConfirmDto {
  @IsString()
  @IsNotEmpty({ message: '결제 정보가 올바르지 않습니다.' })
  paymentId: string;

  @IsString()
  @IsNotEmpty({ message: '결제 승인 정보가 올바르지 않습니다.' })
  paymentKey: string;

  @IsInt()
  @Min(0)
  amount: number;
}
