import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Redis } from 'ioredis';
import { AI_CLIENT, AiClient } from '../../core/ai/ai.interface';
import { buildChatSystemPrompt } from '../../core/ai/prompts/chat-system-prompt';
import { redactPii } from '../../core/redact-pii.util';
import { ChatLog } from './domain/chat-log.entity';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ChatResponseDto } from './dto/chat-response.dto';
import { AI_CHAT_REDIS } from './ai-chat.constants';

// 답변 최대 길이(토큰) — 응답 하나당 비용 상한을 여기서 강제합니다.
const MAX_ANSWER_TOKENS = 500;
// 검색 결과 중 프롬프트에 포함할 최대 상품 수 — 토큰 비용 상한이자, 무관한 상품이
// 컨텍스트에 섞여 답변 품질이 흐려지는 것을 막는 역할도 합니다.
const MAX_CONTEXT_PRODUCTS = 5;

@Injectable()
export class AiChatService {
  private readonly logger = new Logger('AiChat');

  constructor(
    @InjectRepository(ChatLog)
    private readonly chatLogRepository: Repository<ChatLog>,
    @InjectRepository(ProductChatView, 'aiReadOnly')
    private readonly productChatViewRepository: Repository<ProductChatView>,
    @Inject(AI_CLIENT)
    private readonly aiClient: AiClient,
    @Inject(AI_CHAT_REDIS)
    private readonly redis: Redis,
    private readonly configService: ConfigService,
  ) {}

  async ask(message: string): Promise<ChatResponseDto> {
    await this.enforceDailyLimit();

    const products = await this.searchRelevantProducts(message);
    const systemPrompt = buildChatSystemPrompt(
      products.map((p) => ({
        name: p.name,
        description: p.description,
        category: p.category,
        origin: p.origin,
        storageMethod: p.storageMethod,
        price: Number(p.price),
      })),
    );

    const result = await this.aiClient.complete(systemPrompt, message, MAX_ANSWER_TOKENS);
    await this.logInteraction(message, result.text, result.inputTokens, result.outputTokens);

    return { answer: result.text };
  }

  // 상품 전체를 매번 프롬프트에 넣는 대신, 질문과 관련된 상품만 FULLTEXT 검색으로 골라
  // 넣습니다(product.service.ts의 관련도 검색과 동일한 구문 재사용) — 이게 "진짜 RAG"와
  // "단순 컨텍스트 주입"의 차이입니다.
  private async searchRelevantProducts(query: string): Promise<ProductChatView[]> {
    return this.productChatViewRepository
      .createQueryBuilder('product')
      .where('MATCH(product.name, product.description) AGAINST (:q IN NATURAL LANGUAGE MODE)', {
        q: query,
      })
      .limit(MAX_CONTEXT_PRODUCTS)
      .getMany();
  }

  // 예산 상한 체크입니다. 사이트 전역 rate limit(RedisResilientThrottlerGuard)과 달리
  // Redis 조회 자체가 실패하면 fail-open(그냥 통과)이 아니라 fail-closed(거부)로 둡니다 —
  // 이 한도의 목적 자체가 "실제 비용이 드는 AI 호출을 통제"하는 것이라, 한도를 확인할 수
  // 없는 상태에서 그냥 통과시키면 예산 통제가 무력화되기 때문입니다.
  private async enforceDailyLimit(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const key = `ai:chat:count:${today}`;

    let count: number;
    try {
      count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, 60 * 60 * 25);
      }
    } catch (error) {
      this.logger.error(`AI 일일 한도 저장소(Redis) 조회 실패로 요청을 거부합니다: ${error}`);
      throw new ServiceUnavailableException(
        '일시적으로 AI 상담을 이용할 수 없습니다. 잠시 후 다시 시도해주세요.',
      );
    }

    const limit = this.configService.get<number>('ai.dailyRequestLimit') ?? 300;
    if (count > limit) {
      throw new ServiceUnavailableException(
        '오늘 AI 상담 이용 가능 횟수를 초과했습니다. 내일 다시 이용해주세요.',
      );
    }
  }

  private async logInteraction(
    question: string,
    answer: string,
    inputTokens: number,
    outputTokens: number,
  ): Promise<void> {
    const chatLog = this.chatLogRepository.create({
      question: redactPii(question),
      answer: redactPii(answer),
      inputTokens,
      outputTokens,
      feedback: null,
    });
    await this.chatLogRepository.save(chatLog);
  }
}
