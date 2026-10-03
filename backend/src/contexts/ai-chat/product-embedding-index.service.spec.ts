import { Repository } from 'typeorm';
import { ProductEmbeddingIndexService } from './product-embedding-index.service';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ProductEmbedding } from './domain/product-embedding.entity';
import { EmbeddingClient } from '../../core/ai/embeddings/embedding-client.interface';
import { AiReadOnlyConnection } from './ai-read-only-connection';

describe('ProductEmbeddingIndexService', () => {
  let productChatViewRepository: jest.Mocked<Pick<Repository<ProductChatView>, 'find'>>;
  let productEmbeddingRepository: jest.Mocked<Pick<Repository<ProductEmbedding>, 'save'>>;
  let embeddingClient: jest.Mocked<EmbeddingClient>;
  let service: ProductEmbeddingIndexService;

  beforeEach(() => {
    productChatViewRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'p1',
          name: '사과',
          description: '맛있는 사과',
          category: '과일',
          origin: null,
          storageMethod: null,
          price: 12000,
        },
      ] as ProductChatView[]),
    };
    productEmbeddingRepository = {
      save: jest.fn().mockResolvedValue(undefined),
    };
    embeddingClient = {
      embed: jest.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    };

    service = new ProductEmbeddingIndexService(
      productChatViewRepository as unknown as Repository<ProductChatView>,
      productEmbeddingRepository as unknown as Repository<ProductEmbedding>,
      embeddingClient,
      {
        ensureConnected: jest.fn().mockResolvedValue(undefined),
      } as unknown as AiReadOnlyConnection,
    );
  });

  it('활성 상품마다 이름/카테고리/설명을 합쳐 임베딩을 계산하고 저장한다', async () => {
    const result = await service.reindexAll();

    expect(embeddingClient.embed).toHaveBeenCalledWith('사과 과일 맛있는 사과');
    expect(productEmbeddingRepository.save).toHaveBeenCalledWith({
      productId: 'p1',
      embedding: [0.1, 0.2, 0.3],
    });
    expect(result).toEqual({ total: 1 });
  });
});
