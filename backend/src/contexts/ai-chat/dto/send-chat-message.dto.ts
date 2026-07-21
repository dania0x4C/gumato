import { IsString, MaxLength, MinLength } from 'class-validator';

export class SendChatMessageDto {
  @IsString()
  @MinLength(1, { message: '메시지를 입력해주세요.' })
  // 길게 제한할수록 입력 토큰 비용이 커지므로 짧게 제한합니다.
  @MaxLength(300, { message: '300자 이내로 입력해주세요.' })
  message: string;
}
