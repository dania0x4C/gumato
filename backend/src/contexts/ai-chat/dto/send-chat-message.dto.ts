import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ChatHistoryMessageDto {
  @IsIn(['user', 'assistant'])
  role: 'user' | 'assistant';

  @IsString()
  @MaxLength(2000)
  content: string;
}

export class SendChatMessageDto {
  @IsString()
  @MinLength(1, { message: '메시지를 입력해주세요.' })
  // 길게 제한할수록 입력 토큰 비용이 커지므로 짧게 제한합니다.
  @MaxLength(300, { message: '300자 이내로 입력해주세요.' })
  message: string;

  // 이전 대화 턴(프론트가 화면에 표시 중인 메시지 목록)을 그대로 넘겨받아 문맥 유지에
  // 사용합니다. 개수를 제한해 매 요청 입력 토큰 비용이 무한정 커지는 것을 막습니다.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryMessageDto)
  history?: ChatHistoryMessageDto[];
}
