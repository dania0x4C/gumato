import { Body, Controller, Param, Patch, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AiChatService } from './ai-chat.service';
import { SendChatMessageDto } from './dto/send-chat-message.dto';
import { ChatResponseDto } from './dto/chat-response.dto';
import { SubmitChatFeedbackDto } from './dto/submit-chat-feedback.dto';

// 인증 가드 없음 — 비회원도 사용할 수 있는 공개 컨트롤러입니다(GuestOrderController와 동일 패턴).
@Controller('api/chat')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {}

  @Post()
  // 요청마다 실제 비용이 발생하므로 다른 POST(보통 10/60s)보다 엄격하게 제한합니다.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async send(@Body() dto: SendChatMessageDto): Promise<ChatResponseDto> {
    return this.aiChatService.ask(dto.message, dto.history ?? []);
  }

  // Server-Sent Events로 토큰이 생성되는 대로 실시간 전송합니다. @Res()로 Nest의 기본
  // 응답 직렬화를 끄고 직접 스트림을 제어합니다 — 일일 한도 초과 같은 "시작 전 실패"는
  // 평소처럼 JSON 에러 응답으로 보내고, 스트림이 이미 시작된 뒤의 실패만 SSE 프레임으로
  // 알립니다(헤더를 보낸 뒤에는 HTTP 상태 코드를 바꿀 수 없기 때문입니다).
  @Post('stream')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async stream(@Body() dto: SendChatMessageDto, @Res() res: Response): Promise<void> {
    const generator = this.aiChatService.askStream(dto.message, dto.history ?? []);

    let next: IteratorResult<string, ChatResponseDto>;
    try {
      next = await generator.next();
    } catch (error) {
      const status = this.isHttpLikeError(error) ? error.getStatus() : 500;
      const message = error instanceof Error ? error.message : '답변 생성에 실패했습니다.';
      res.status(status).json({ message });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      while (!next.done) {
        res.write(`data: ${JSON.stringify({ delta: next.value })}\n\n`);
        next = await generator.next();
      }
      const result = next.value;
      res.write(
        `data: ${JSON.stringify({ done: true, id: result.id, answer: result.answer })}\n\n`,
      );
    } catch {
      res.write(`data: ${JSON.stringify({ error: '답변 생성 중 오류가 발생했습니다.' })}\n\n`);
    } finally {
      res.end();
    }
  }

  private isHttpLikeError(error: unknown): error is { getStatus: () => number } {
    return (
      typeof error === 'object' &&
      error !== null &&
      typeof (error as { getStatus?: unknown }).getStatus === 'function'
    );
  }

  @Patch('logs/:id/feedback')
  async submitFeedback(
    @Param('id') id: string,
    @Body() dto: SubmitChatFeedbackDto,
  ): Promise<{ success: true }> {
    await this.aiChatService.submitFeedback(id, dto.feedback);
    return { success: true };
  }
}
