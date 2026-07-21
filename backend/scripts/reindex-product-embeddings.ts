// product_chat_view의 모든 활성 상품에 대해 임베딩을 (재)계산해서 chat_product_embeddings에
// 저장합니다. 상품을 새로 추가/수정한 뒤 수동으로 실행합니다: npm run ai:reindex
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ProductEmbeddingIndexService } from '../src/contexts/ai-chat/product-embedding-index.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const indexService = app.get(ProductEmbeddingIndexService);

  console.log('상품 임베딩 재인덱싱 시작...');
  const { total } = await indexService.reindexAll();
  console.log(`완료: ${total}개 상품 임베딩 갱신`);

  try {
    await app.close();
  } catch (error) {
    console.error('앱 컨텍스트 종료 중 오류(재인덱싱 결과에는 영향 없음):', error);
  }
}

main().catch((error) => {
  console.error('재인덱싱 중 오류:', error);
  process.exitCode = 1;
});
