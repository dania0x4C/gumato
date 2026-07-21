import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { AiChatService } from './ai-chat.service';
import { ChatLog } from './domain/chat-log.entity';
import { ProductChatView } from './domain/product-chat-view.entity';
import { AiClient } from '../../core/ai/ai.interface';

describe('AiChatService', () => {
  let chatLogRepository: jest.Mocked<Pick<Repository<ChatLog>, 'create' | 'save'>>;
  let productChatViewRepository: jest.Mocked<
    Pick<Repository<ProductChatView>, 'createQueryBuilder'>
  >;
  let queryBuilderMock: { where: jest.Mock; limit: jest.Mock; getMany: jest.Mock };
  let aiClient: jest.Mocked<AiClient>;
  let redis: { incr: jest.Mock; expire: jest.Mock };
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let service: AiChatService;

  beforeEach(() => {
    queryBuilderMock = {
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    chatLogRepository = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockResolvedValue(undefined),
    };
    productChatViewRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
    };
    aiClient = {
      complete: jest.fn().mockResolvedValue({ text: '답변', inputTokens: 10, outputTokens: 5 }),
    };
    redis = {
      incr: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(undefined),
    };
    configService = { get: jest.fn().mockReturnValue(300) };

    service = new AiChatService(
      chatLogRepository as unknown as Repository<ChatLog>,
      productChatViewRepository as unknown as Repository<ProductChatView>,
      aiClient,
      redis as never,
      configService as unknown as ConfigService,
    );
  });

  describe('ask', () => {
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
      expect(queryBuilderMock.limit).toHaveBeenCalledWith(5);
      expect(aiClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('사과'),
        '사과 얼마예요?',
        500,
      );
      expect(result).toEqual({ answer: '답변' });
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
});
