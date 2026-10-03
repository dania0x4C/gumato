import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { AiChatService } from './ai-chat.service';
import { ChatLog } from './domain/chat-log.entity';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ProductEmbedding } from './domain/product-embedding.entity';
import { AiClient } from '../../core/ai/ai.interface';
import { EmbeddingClient } from '../../core/ai/embeddings/embedding-client.interface';
import { AiReadOnlyConnection } from './ai-read-only-connection';

describe('AiChatService', () => {
  let chatLogRepository: jest.Mocked<Pick<Repository<ChatLog>, 'create' | 'save' | 'update'>>;
  let productChatViewRepository: jest.Mocked<
    Pick<Repository<ProductChatView>, 'createQueryBuilder' | 'find'>
  >;
  let productEmbeddingRepository: jest.Mocked<Pick<Repository<ProductEmbedding>, 'find'>>;
  let queryBuilderMock: {
    where: jest.Mock;
    orderBy: jest.Mock;
    limit: jest.Mock;
    getMany: jest.Mock;
  };
  let aiClient: jest.Mocked<AiClient>;
  let embeddingClient: jest.Mocked<EmbeddingClient>;
  let redis: { incr: jest.Mock; expire: jest.Mock };
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let aiReadOnlyConnection: { ensureConnected: jest.Mock };
  let service: AiChatService;

  beforeEach(() => {
    queryBuilderMock = {
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    chatLogRepository = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'log-1', ...value })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    productChatViewRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
      find: jest.fn().mockResolvedValue([]),
    };
    productEmbeddingRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    aiClient = {
      complete: jest.fn().mockResolvedValue({ text: '답변', inputTokens: 10, outputTokens: 5 }),
      // eslint-disable-next-line @typescript-eslint/require-await
      stream: jest.fn().mockImplementation(async function* () {
        yield '답';
        yield '변';
        return { text: '답변', inputTokens: 10, outputTokens: 5 };
      }),
    };
    embeddingClient = {
      embed: jest.fn().mockResolvedValue([]),
    };
    redis = {
      incr: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(undefined),
    };
    configService = { get: jest.fn().mockReturnValue(300) };
    aiReadOnlyConnection = { ensureConnected: jest.fn().mockResolvedValue(undefined) };

    service = new AiChatService(
      chatLogRepository as unknown as Repository<ChatLog>,
      productChatViewRepository as unknown as Repository<ProductChatView>,
      productEmbeddingRepository as unknown as Repository<ProductEmbedding>,
      aiClient,
      embeddingClient,
      redis as never,
      configService as unknown as ConfigService,
      aiReadOnlyConnection as unknown as AiReadOnlyConnection,
    );
  });

  describe('ask', () => {
    it('읽기전용 DB에 연결할 수 없으면 일일 한도를 소모하거나 AI를 호출하지 않고 503으로 거절한다', async () => {
      aiReadOnlyConnection.ensureConnected.mockRejectedValue(
        new ServiceUnavailableException('AI 상담을 준비 중입니다.'),
      );

      await expect(service.ask('사과 얼마예요?')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(redis.incr).not.toHaveBeenCalled();
      expect(aiClient.complete).not.toHaveBeenCalled();
    });

    it('관련 상품을 검색해서 프롬프트에 포함하고 AI 응답을 반환한다', async () => {
      queryBuilderMock.getMany.mockResolvedValue([
        {
          id: 'p1',
          name: '사과',
          description: '맛있는 사과',
          category: '과일',
          origin: '경북',
          storageMethod: '냉장',
          price: 5000,
        },
      ]);

      const result = await service.ask('사과 얼마예요?');

      expect(queryBuilderMock.where).toHaveBeenCalledWith(
        expect.stringContaining('MATCH(product.name, product.description)'),
        { q: '사과 얼마예요?' },
      );
      expect(queryBuilderMock.limit).toHaveBeenCalledWith(30);
      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('사과'),
        [{ role: 'user', content: '사과 얼마예요?' }],
        500,
      );
      expect(result).toEqual({ id: 'log-1', answer: '답변' });
    });

    it('이전 대화 기록을 함께 넘기면 AI 호출에 문맥으로 포함된다(대화 이어짐)', async () => {
      const history = [
        { role: 'user' as const, content: '사과 얼마예요?' },
        { role: 'assistant' as const, content: '사과는 12000원입니다.' },
      ];

      await service.ask('그럼 배추는요?', history);

      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.any(String),
        [...history, { role: 'user', content: '그럼 배추는요?' }],
        500,
      );
    });

    it('카테고리성 질문은 상품명/설명뿐 아니라 카테고리로도 검색한다', async () => {
      await service.ask('채소 뭐 있어요?');

      // 후보 상한을 넘는 카테고리에서도 같은 질문엔 같은 후보가 나오도록 정렬을 고정합니다.
      expect(queryBuilderMock.orderBy).toHaveBeenCalledWith('product.id', 'ASC');

      expect(queryBuilderMock.where).toHaveBeenCalledWith('LOCATE(product.category, :q) > 0', {
        q: '채소 뭐 있어요?',
      });
    });

    it('이전 질문에서 이미 걸렸던 카테고리도 뒤이은 질문의 검색 범위에 계속 포함된다', async () => {
      const history = [{ role: 'user' as const, content: '채소 뭐 있어요?' }];

      await service.ask('그중에 제일 싼 건 뭐예요?', history);

      expect(queryBuilderMock.where).toHaveBeenCalledWith('LOCATE(product.category, :q) > 0', {
        q: '그중에 제일 싼 건 뭐예요? 채소 뭐 있어요?',
      });
    });

    it('검색어는 이번 질문을 맨 앞에 두고, 최근 이전 질문부터 길이 상한(300자)까지만 덧붙인다', async () => {
      const history = [
        { role: 'user' as const, content: '오래된 질문 '.repeat(40) }, // 280자 — 더하면 상한 초과라 제외
        { role: 'assistant' as const, content: '답변' },
        { role: 'user' as const, content: '채소 뭐 있어요?' },
      ];

      await service.ask('그중에 제일 싼 건 뭐예요?', history);

      expect(queryBuilderMock.where).toHaveBeenCalledWith('LOCATE(product.category, :q) > 0', {
        q: '그중에 제일 싼 건 뭐예요? 채소 뭐 있어요?',
      });
      expect(embeddingClient.embed).toHaveBeenCalledWith(
        '그중에 제일 싼 건 뭐예요? 채소 뭐 있어요?',
      );
    });

    it('키워드/카테고리로 못 찾아도 임베딩 유사도로 관련 상품을 찾아 답변에 포함한다', async () => {
      // 키워드/카테고리 검색은 빈 결과(동의어라 문자 그대로는 안 걸림을 흉내).
      queryBuilderMock.getMany.mockResolvedValue([]);
      productChatViewRepository.find.mockResolvedValue([
        {
          id: 'p1',
          name: '수박',
          description: '여름 대표 과일',
          category: '과일',
          origin: null,
          storageMethod: null,
          price: 18000,
        },
        {
          id: 'p2',
          name: '무',
          description: '김장에 쓰는 채소',
          category: '채소',
          origin: null,
          storageMethod: null,
          price: 3500,
        },
      ] as ProductChatView[]);
      productEmbeddingRepository.find.mockResolvedValue([
        { productId: 'p1', embedding: [1, 0], updatedAt: new Date() },
        { productId: 'p2', embedding: [0, 1], updatedAt: new Date() },
      ] as ProductEmbedding[]);
      // 질의 벡터가 p1(수박)과 완전히 같은 방향 → p1이 1순위로 재정렬되어야 함.
      embeddingClient.embed.mockResolvedValue([1, 0]);

      await service.ask('더위 식힐 시원한 거 뭐 있어요?');

      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('수박'),
        expect.anything(),
        500,
      );
    });

    it('정확히 이름이 일치하는 키워드 매칭 상품은 의미 유사도가 낮아도 최종 결과에서 밀려나지 않는다', async () => {
      // 1차 eval에서 실제로 발견된 버그를 재현: "애호박"을 정확히 검색했는데도, 다른
      // 상품들이 임베딩 유사도가 더 높다는 이유로 최종 목록에서 밀려났었음. RRF로 바꾼
      // 뒤에는 키워드 1순위 상품이 의미 채널에서 아예 없어도(임베딩 미계산 등) 살아남아야 함.
      const target = {
        id: 'zucchini',
        name: '애호박',
        description: '부드러운 애호박',
        category: '채소',
        origin: '충북 음성',
        storageMethod: '실온',
        price: 3000,
      };
      queryBuilderMock.getMany.mockResolvedValue([target]);
      // 의미 채널에는 완전히 다른 상품 9개가 target보다 먼저 랭크되어 있다고 가정.
      const otherProducts = Array.from({ length: 9 }, (_, index) => ({
        id: `other-${index}`,
        name: `상품${index}`,
        description: '설명',
        category: '채소',
        origin: null,
        storageMethod: null,
        price: 1000,
      }));
      productChatViewRepository.find.mockResolvedValue([
        ...otherProducts,
        target,
      ] as ProductChatView[]);
      productEmbeddingRepository.find.mockResolvedValue(
        otherProducts.map((p) => ({
          productId: p.id,
          embedding: [1, 0],
          updatedAt: new Date(),
        })) as ProductEmbedding[],
      );
      embeddingClient.embed.mockResolvedValue([1, 0]);

      await service.ask('애호박 원산지가 어디예요?');

      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('애호박'),
        expect.anything(),
        500,
      );
    });

    it('임베딩 검색이 실패해도(fail-open) 키워드/카테고리 결과만으로 정상 응답한다', async () => {
      queryBuilderMock.getMany.mockResolvedValue([
        {
          id: 'p1',
          name: '사과',
          description: '맛있는 사과',
          category: '과일',
          origin: '경북',
          storageMethod: '냉장',
          price: 5000,
        },
      ]);
      embeddingClient.embed.mockRejectedValue(new Error('모델 로딩 실패'));

      const result = await service.ask('사과 얼마예요?');

      expect(result).toEqual({ id: 'log-1', answer: '답변' });
      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('사과'),
        expect.anything(),
        500,
      );
    });

    it('검색된 상품이 없어도 AI를 호출하고, 질문/답변을 마스킹해서 로그에 남긴다', async () => {
      aiClient.complete.mockResolvedValue({
        text: '제 연락처는 010-1234-5678입니다',
        inputTokens: 3,
        outputTokens: 2,
      });

      await service.ask('제 이메일은 test@example.com이에요');

      expect(chatLogRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          question: expect.stringContaining('[REDACTED]'),
          answer: expect.stringContaining('[REDACTED]'),
        }),
      );
      expect(chatLogRepository.save).toHaveBeenCalled();
    });

    it('출력 가드레일: AI 응답에 개인정보 패턴이 섞여 있으면 사용자에게 보여주는 답변에서도 마스킹한다', async () => {
      // 로그에만 마스킹을 적용하고 실제 응답 원문은 그대로 내보내던 버그의 회귀 테스트 —
      // 프롬프트 지시만 믿지 않고 코드 레벨에서도 한 번 더 막아야 합니다(defense-in-depth).
      aiClient.complete.mockResolvedValue({
        text: '문의는 010-1234-5678로 연락주세요',
        inputTokens: 3,
        outputTokens: 2,
      });

      const result = await service.ask('연락처 알려줘');

      expect(result.answer).not.toContain('010-1234-5678');
      expect(result.answer).toContain('[REDACTED]');
    });

    it('일일 한도를 초과하면 AI를 호출하지 않고 거부한다', async () => {
      redis.incr.mockResolvedValue(301);

      await expect(service.ask('질문')).rejects.toThrow(ServiceUnavailableException);
      expect(aiClient.complete).not.toHaveBeenCalled();
    });

    it('Redis 조회 자체가 실패하면(fail-closed) AI를 호출하지 않고 거부한다', async () => {
      redis.incr.mockRejectedValue(new Error('connection refused'));

      await expect(service.ask('질문')).rejects.toThrow(ServiceUnavailableException);
      expect(aiClient.complete).not.toHaveBeenCalled();
    });
  });

  describe('askStream', () => {
    const collectStream = async <T, R>(
      generator: AsyncGenerator<T, R, void>,
    ): Promise<{ chunks: T[]; result: R }> => {
      const chunks: T[] = [];
      let next = await generator.next();
      while (!next.done) {
        chunks.push(next.value);
        next = await generator.next();
      }
      return { chunks, result: next.value };
    };

    it('토큰 조각을 순서대로 yield하고, 끝나면 로그 id와 최종 답변을 반환한다', async () => {
      const { chunks, result } = await collectStream(service.askStream('사과 얼마예요?'));

      expect(chunks).toEqual(['답', '변']);
      expect(result).toEqual({ id: 'log-1', answer: '답변' });
    });

    it('일일 한도를 초과하면 스트림을 시작하지 않고 거부한다', async () => {
      redis.incr.mockResolvedValue(301);

      await expect(collectStream(service.askStream('질문'))).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(aiClient.stream).not.toHaveBeenCalled();
    });

    it('스트림이 끝난 뒤 반환하는 최종 답변에는 출력 가드레일(PII 마스킹/마크다운 제거)이 적용된다', async () => {
      aiClient.stream.mockImplementation(async function* () {
        yield '**연락처**';
        yield '는 010-1234-5678';
        return { text: '**연락처**는 010-1234-5678', inputTokens: 3, outputTokens: 2 };
      });

      const { result } = await collectStream(service.askStream('연락처 알려줘'));

      expect(result.answer).not.toContain('**');
      expect(result.answer).not.toContain('010-1234-5678');
      expect(result.answer).toContain('[REDACTED]');
    });
  });

  describe('submitFeedback', () => {
    it('대화 기록에 피드백을 저장한다', async () => {
      await service.submitFeedback('log-1', 'up');

      expect(chatLogRepository.update).toHaveBeenCalledWith('log-1', { feedback: 'up' });
    });

    it('존재하지 않는 대화 기록이면 404를 던진다', async () => {
      chatLogRepository.update.mockResolvedValue({ affected: 0 } as never);

      await expect(service.submitFeedback('missing', 'down')).rejects.toThrow(NotFoundException);
    });
  });
});
