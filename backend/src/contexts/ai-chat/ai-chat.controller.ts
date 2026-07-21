import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AiChatService } from './ai-chat.service';
import { SendChatMessageDto } from './dto/send-chat-message.dto';
import { ChatResponseDto } from './dto/chat-response.dto';

// 인증 가드 없음 — 비회원도 사용할 수 있는 공개 컨트롤러입니다(GuestOrderController와 동일 패턴).
@Controller('api/chat')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {}

  @Post()
  // 요청마다 실제 비용이 발생하므로 다른 POST(보통 10/60s)보다 엄격하게 제한합니다.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async send(@Body() dto: SendChatMessageDto): Promise<ChatResponseDto> {
    return this.aiChatService.ask(dto.message);
  }
}
