import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  EMBEDDING_CLIENT,
  EmbeddingClient,
} from '../../core/ai/embeddings/embedding-client.interface';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ProductEmbedding } from './domain/product-embedding.entity';
import { AiReadOnlyConnection } from './ai-read-only-connection';

// product_chat_view의 상품 텍스트로 임베딩을 계산해 chat_product_embeddings에 저장합니다.
// 상품이 자주 바뀌지 않는 소규모 카탈로그라 실시간 반영 대신, 상품 변경 후 수동으로
// npm run ai:reindex를 실행하는 방식을 택했습니다(스케줄러를 도입하면 실시간에 가깝게
// 만들 수 있지만, 지금 트래픽/변경 빈도에는 과합니다).
@Injectable()
export class ProductEmbeddingIndexService {
  private readonly logger = new Logger('ProductEmbeddingIndex');

  constructor(
    @InjectRepository(ProductChatView, 'aiReadOnly')
    private readonly productChatViewRepository: Repository<ProductChatView>,
    @InjectRepository(ProductEmbedding)
    private readonly productEmbeddingRepository: Repository<ProductEmbedding>,
    @Inject(EMBEDDING_CLIENT)
    private readonly embeddingClient: EmbeddingClient,
    private readonly aiReadOnlyConnection: AiReadOnlyConnection,
  ) {}

  async reindexAll(): Promise<{ total: number }> {
    await this.aiReadOnlyConnection.ensureConnected();
    const products = await this.productChatViewRepository.find();

    for (const product of products) {
      // 이름/카테고리/설명을 함께 넣어야 "채소" 같은 카테고리 단어나 상품명 둘 다에
      // 의미적으로 반응합니다.
      const text = `${product.name} ${product.category} ${product.description}`;
      const embedding = await this.embeddingClient.embed(text);
      await this.productEmbeddingRepository.save({ productId: product.id, embedding });
      this.logger.log(`임베딩 갱신: ${product.name}`);
    }

    return { total: products.length };
  }
}
