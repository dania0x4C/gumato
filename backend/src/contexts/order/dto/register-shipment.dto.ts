import { IsNotEmpty, IsString } from 'class-validator';

export class RegisterShipmentDto {
  @IsString()
  @IsNotEmpty({ message: '택배사를 입력해주세요.' })
  courier: string;

  @IsString()
  @IsNotEmpty({ message: '송장번호를 입력해주세요.' })
  trackingNumber: string;
}
