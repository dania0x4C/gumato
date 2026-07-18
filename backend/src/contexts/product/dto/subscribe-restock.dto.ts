import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SubscribeRestockDto {
  // 이메일 또는 전화번호를 그대로 받아 서비스 레이어에서 형식을 판별합니다.
  @IsString()
  @IsNotEmpty({ message: '알림받을 이메일 또는 연락처를 입력해주세요.' })
  contact: string;

  @IsOptional()
  @IsString()
  productOptionId?: string;
}
