import { Module } from '@nestjs/common';
import { EMBEDDING_CLIENT } from './embedding-client.interface';
import { LocalEmbeddingService } from './local-embedding.service';

@Module({
  providers: [{ provide: EMBEDDING_CLIENT, useClass: LocalEmbeddingService }],
  exports: [EMBEDDING_CLIENT],
})
export class EmbeddingModule {}
