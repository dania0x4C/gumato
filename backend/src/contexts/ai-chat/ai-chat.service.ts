import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Redis } from 'ioredis';
import { AI_CLIENT, AiClient, AiMessage } from '../../core/ai/ai.interface';
import { buildChatSystemPrompt } from '../../core/ai/prompts/chat-system-prompt';
import { redactPii } from '../../core/redact-pii.util';
import { stripMarkdownFormatting } from '../../core/ai/strip-markdown-formatting.util';
import {
  EMBEDDING_CLIENT,
  EmbeddingClient,
} from '../../core/ai/embeddings/embedding-client.interface';
import { dotProduct } from '../../core/ai/embeddings/cosine-similarity';
import { ChatLog } from './domain/chat-log.entity';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ProductEmbedding } from './domain/product-embedding.entity';
import { ChatResponseDto } from './dto/chat-response.dto';
import { AI_CHAT_REDIS } from './ai-chat.constants';
import { AiReadOnlyConnection } from './ai-read-only-connection';

interface ScoredProduct {
  product: ProductChatView;
  score: number;
}

// 답변 최대 길이(토큰) — 응답 하나당 비용 상한을 여기서 강제합니다.
const MAX_ANSWER_TOKENS = 500;
// 검색 결과 중 프롬프트에 포함할 최대 상품 수 — 토큰 비용 상한이자, 무관한 상품이
// 컨텍스트에 섞여 답변 품질이 흐려지는 것을 막는 역할도 합니다. 대화가 이어질수록
// 관련 상품이 누적되므로, 단발성 검색보다 약간 여유 있게 잡습니다.
const MAX_CONTEXT_PRODUCTS = 10;
// 각 검색 채널(키워드/카테고리)이 DB에서 가져오는 후보 수 상한입니다. MAX_CONTEXT_PRODUCTS
// 보다 넉넉하게 잡아야, 최종 결합(fuseAndRank) 전에 SQL LIMIT만으로 좋은 후보가 미리
// 잘려나가는 걸 막을 수 있습니다(실제로 겪은 버그: 카테고리 안 상품이 14개인데 SQL이
// 8개만 반환해서 최종 결과에 낄 기회조차 없었음).
const CANDIDATE_POOL_LIMIT = 30;
// Reciprocal Rank Fusion(RRF, Cormack et al., 2009)에 쓰는 상수입니다. 채널별 "순위"만
// 결합하고 원 점수는 쓰지 않습니다 — MySQL 관련도 점수와 코사인 유사도는 스케일이 완전히
// 달라서 점수 그대로 합치면 한쪽이 결과를 과도하게 좌우합니다. k=60은 원 논문에서
// 실험적으로 안정적이라고 밝힌 값입니다.
const RRF_K = 60;
// 프론트가 함께 보내는 이전 대화 턴 수 상한(SendChatMessageDto와 동일한 값) — 방어적으로
// 서비스 레이어에서도 다시 한 번 자릅니다(DTO 검증을 우회한 직접 호출 대비).
const MAX_HISTORY_MESSAGES = 20;
// 검색어(이번 질문 + 최근 이전 질문들) 길이 상한입니다. 이번 질문 자체의 상한(DTO 300자)과
// 맞춰, 짧은 질문이면 최근 2~3개 질문 문맥까지 담기고 긴 질문이면 이번 질문만 씁니다.
// 300자 기준 FULLTEXT 약 10ms로, 상한이 없을 때 최악 약 585ms 대비 비용이 일정하게 묶입니다.
const MAX_SEARCH_TEXT_LENGTH = 300;

@Injectable()
export class AiChatService {
  private readonly logger = new Logger('AiChat');

  constructor(
    @InjectRepository(ChatLog)
    private readonly chatLogRepository: Repository<ChatLog>,
    @InjectRepository(ProductChatView, 'aiReadOnly')
    private readonly productChatViewRepository: Repository<ProductChatView>,
    @InjectRepository(ProductEmbedding)
    private readonly productEmbeddingRepository: Repository<ProductEmbedding>,
    @Inject(AI_CLIENT)
    private readonly aiClient: AiClient,
    @Inject(EMBEDDING_CLIENT)
    private readonly embeddingClient: EmbeddingClient,
    @Inject(AI_CHAT_REDIS)
    private readonly redis: Redis,
    private readonly configService: ConfigService,
    private readonly aiReadOnlyConnection: AiReadOnlyConnection,
  ) {}

  async ask(message: string, history: AiMessage[] = []): Promise<ChatResponseDto> {
    // 읽기전용 DB에 연결할 수 없으면 일일 한도를 소모하기 전에 바로 503으로 거절합니다.
    await this.aiReadOnlyConnection.ensureConnected();
    await this.enforceDailyLimit();
    const { systemPrompt, messages } = await this.buildPromptContext(message, history);

    const result = await this.aiClient.complete(systemPrompt, messages, MAX_ANSWER_TOKENS);

    // 출력 단계 가드레일입니다. 시스템 프롬프트가 개인정보를 답하지 말라고, 마크다운
    // 서식을 쓰지 말라고 지시하지만, 프롬프트 지시만 믿지 않고(defense-in-depth) 실제로
    // 사용자에게 보여주는 응답 자체를 코드 레벨에서 한 번 더 다듬습니다 — 지금까지는
    // 로그 저장 시에만 PII를 마스킹하고 정작 화면에 보여주는 원문에는 적용하지 않았고,
    // 마크다운도 eval 중 "**엽채류**"처럼 지시를 놓친 사례가 실제로 있었습니다.
    const safeAnswer = stripMarkdownFormatting(redactPii(result.text));
    const chatLogId = await this.logInteraction(
      message,
      safeAnswer,
      result.inputTokens,
      result.outputTokens,
    );

    return { id: chatLogId, answer: safeAnswer };
  }

  // ask()의 스트리밍 버전 — 토큰이 생성되는 대로 원문 그대로 yield해서 프론트가 실시간
  // 타이핑 효과를 보여줄 수 있게 합니다. PII 마스킹/마크다운 제거 같은 가드레일은 델타
  // 단위(글자 몇 개씩 조각남)로는 정확히 적용할 수 없어서(예: 전화번호 패턴이 조각
  // 경계에서 반으로 잘릴 수 있음) 스트리밍 중에는 원문을 그대로 보내고, 스트림이 끝난
  // 뒤 결과값으로 안전하게 정제된 최종 텍스트를 반환합니다 — 프론트는 스트림 종료 시
  // 화면에 표시된 텍스트를 이 최종본으로 교체해야 합니다.
  async *askStream(
    message: string,
    history: AiMessage[] = [],
  ): AsyncGenerator<string, ChatResponseDto, void> {
    // 읽기전용 DB에 연결할 수 없으면 일일 한도를 소모하기 전에 바로 503으로 거절합니다.
    await this.aiReadOnlyConnection.ensureConnected();
    await this.enforceDailyLimit();
    const { systemPrompt, messages } = await this.buildPromptContext(message, history);

    const generator = this.aiClient.stream(systemPrompt, messages, MAX_ANSWER_TOKENS);
    let next = await generator.next();
    while (!next.done) {
      yield next.value;
      next = await generator.next();
    }
    const result = next.value;

    const safeAnswer = stripMarkdownFormatting(redactPii(result.text));
    const chatLogId = await this.logInteraction(
      message,
      safeAnswer,
      result.inputTokens,
      result.outputTokens,
    );

    return { id: chatLogId, answer: safeAnswer };
  }

  private async buildPromptContext(
    message: string,
    history: AiMessage[],
  ): Promise<{ systemPrompt: string; messages: AiMessage[] }> {
    const trimmedHistory = history.slice(-MAX_HISTORY_MESSAGES);
    const searchText = this.buildSearchText(message, trimmedHistory);
    const products = await this.searchRelevantProducts(searchText);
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
    const messages: AiMessage[] = [...trimmedHistory, { role: 'user', content: message }];
    return { systemPrompt, messages };
  }

  // 답변 하나하나에 대한 실사용 피드백(👍/👎)을 남깁니다 — eval 테스트셋만으로는 잡히지
  // 않는, 실제 사용자가 겪은 오답 사례를 찾아내는 통로입니다.
  async submitFeedback(chatLogId: string, feedback: 'up' | 'down'): Promise<void> {
    const result = await this.chatLogRepository.update(chatLogId, { feedback });
    if (result.affected === 0) {
      throw new NotFoundException('해당 대화 기록을 찾을 수 없습니다.');
    }
  }

  // 이번 질문뿐 아니라 이 대화에서 사용자가 이미 물어본 내용까지 함께 검색 대상으로 삼아,
  // 앞서 걸렸던 상품 정보를 뒤 질문에서도 계속 활용하고 새로 겹치는 상품이 나오면 그것도
  // 추가로 끌어옵니다. 단, 이전 질문을 전부 이어 붙이면 검색어가 최대 2만 자까지 커져
  // FULLTEXT(ngram)/LOCATE 비용이 길이에 비례해 폭증하고(2만 자 기준 FULLTEXT 약 585ms),
  // 임베딩 모델은 앞부분만 읽기 때문에 정작 이번 질문이 의미 검색에서 잘려나갑니다.
  // 그래서 이번 질문을 맨 앞에 두고, 최근 질문부터 길이 상한까지만 덧붙입니다.
  private buildSearchText(message: string, history: AiMessage[]): string {
    const parts = [message];
    let length = message.length;
    const priorUserMessages = history.filter((m) => m.role === 'user').map((m) => m.content);
    for (const prior of priorUserMessages.reverse()) {
      if (length + 1 + prior.length > MAX_SEARCH_TEXT_LENGTH) {
        break;
      }
      parts.push(prior);
      length += 1 + prior.length;
    }
    return parts.join(' ');
  }

  // 상품 전체를 매번 프롬프트에 넣는 대신, 질문과 관련된 상품만 골라 넣습니다 — 이게
  // "진짜 RAG"와 "단순 컨텍스트 주입"의 차이입니다. 세 채널을 병행합니다(하이브리드 검색):
  // 이름/설명 키워드 매칭(FULLTEXT, sparse), 카테고리 매칭(예: "채소 뭐 있어요?" 같은
  // 카테고리 단위 질문), 임베딩 의미 유사도(dense, "제사상에 올릴 과일" 처럼 상품
  // 이름/카테고리와 문자 그대로는 안 겹치지만 의미적으로 관련된 경우).
  private async searchRelevantProducts(searchText: string): Promise<ProductChatView[]> {
    const [byKeyword, byCategory, semanticRanking] = await Promise.all([
      this.productChatViewRepository
        .createQueryBuilder('product')
        .where('MATCH(product.name, product.description) AGAINST (:q IN NATURAL LANGUAGE MODE)', {
          q: searchText,
        })
        // ORDER BY 없이 LIMIT만 걸면 MySQL이 관련도 순으로 반환한다는 보장이 없어(실제로
        // 관련도가 가장 높은 상품이 잘려나가는 문제를 겪음), 관련도 점수로 명시 정렬합니다.
        .orderBy(
          'MATCH(product.name, product.description) AGAINST (:q IN NATURAL LANGUAGE MODE)',
          'DESC',
        )
        .limit(CANDIDATE_POOL_LIMIT)
        .getMany(),
      this.productChatViewRepository
        .createQueryBuilder('product')
        .where('LOCATE(product.category, :q) > 0', { q: searchText })
        // ORDER BY 없이 LIMIT만 걸면 한 카테고리 상품이 후보 상한을 넘을 때 어떤 상품이
        // 뽑힐지 MySQL이 보장하지 않아, 같은 질문에도 답변이 달라질 수 있습니다. PK(id)
        // 순서로 고정하는 이유: PK 정렬은 클러스터드 인덱스를 그대로 읽어 30개를 채우는
        // 즉시 멈추므로 추가 비용이 없습니다(이름순 정렬은 매칭 행 전체를 정렬해 약 14ms 증가).
        .orderBy('product.id', 'ASC')
        .limit(CANDIDATE_POOL_LIMIT)
        .getMany(),
      this.rankBySemanticSimilarity(searchText),
    ]);

    return this.fuseAndRank(byKeyword, byCategory, semanticRanking).slice(0, MAX_CONTEXT_PRODUCTS);
  }

  // Reciprocal Rank Fusion(RRF, Cormack·Clarke·Buettcher, 2009 "Reciprocal Rank Fusion
  // Outperforms Condorcet and Individual Rank Learning Methods") — 여러 검색 채널의 결과를
  // 점수가 아니라 "순위"로 결합합니다. 이전 구현은 병합 후 의미 유사도 점수로만 재정렬해서,
  // 정확히 이름이 일치하는 키워드 매칭(예: "애호박")이 의미 유사도 점수가 낮다는 이유로
  // 최종 상위 N에서 밀려나는 문제가 실제로 있었습니다(1차 eval에서 발견). RRF는 어느
  // 채널에서든 상위에 있으면 최종 점수도 높게 나오도록 보장해 이 문제를 없앱니다.
  private fuseAndRank(
    byKeyword: ProductChatView[],
    byCategory: ProductChatView[],
    semanticRanking: ScoredProduct[],
  ): ProductChatView[] {
    const rrfScoreByProductId = new Map<string, number>();
    const productById = new Map<string, ProductChatView>();

    const addRanking = (ranked: ProductChatView[]): void => {
      ranked.forEach((product, index) => {
        productById.set(product.id, product);
        const current = rrfScoreByProductId.get(product.id) ?? 0;
        rrfScoreByProductId.set(product.id, current + 1 / (RRF_K + index + 1));
      });
    };

    addRanking(byKeyword);
    addRanking(byCategory);
    addRanking(semanticRanking.map(({ product }) => product));

    return Array.from(productById.values()).sort(
      (a, b) => (rrfScoreByProductId.get(b.id) ?? 0) - (rrfScoreByProductId.get(a.id) ?? 0),
    );
  }

  // 임베딩은 키워드/카테고리 검색을 보강하는 추가 채널입니다 — 모델 로딩 실패 등으로
  // 이 단계가 실패해도 기존 키워드/카테고리 검색만으로 계속 답변할 수 있어야 하므로,
  // 여기서 발생하는 에러는 전체 응답을 막지 않고 빈 결과로 대체합니다(fail-open).
  private async rankBySemanticSimilarity(searchText: string): Promise<ScoredProduct[]> {
    try {
      const [queryEmbedding, products, embeddings] = await Promise.all([
        this.embeddingClient.embed(searchText),
        this.productChatViewRepository.find(),
        this.productEmbeddingRepository.find(),
      ]);

      const vectorByProductId = new Map(embeddings.map((e) => [e.productId, e.embedding]));

      return products
        .filter((product) => vectorByProductId.has(product.id))
        .map((product) => ({
          product,
          score: dotProduct(queryEmbedding, vectorByProductId.get(product.id) as number[]),
        }))
        .sort((a, b) => b.score - a.score);
    } catch (error) {
      this.logger.warn(`의미 기반 검색 실패, 키워드/카테고리 결과만 사용합니다: ${error}`);
      return [];
    }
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
  ): Promise<string> {
    const chatLog = this.chatLogRepository.create({
      question: redactPii(question),
      answer: redactPii(answer),
      inputTokens,
      outputTokens,
      feedback: null,
    });
    const saved = await this.chatLogRepository.save(chatLog);
    return saved.id;
  }
}
