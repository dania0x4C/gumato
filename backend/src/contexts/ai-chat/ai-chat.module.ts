import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { ChatLog } from './domain/chat-log.entity';
import { ProductChatView } from './domain/product-chat-view.entity';
import { ProductEmbedding } from './domain/product-embedding.entity';
import { AiChatService } from './ai-chat.service';
import { AiChatController } from './ai-chat.controller';
import { ProductEmbeddingIndexService } from './product-embedding-index.service';
import { AiModule } from '../../core/ai/ai.module';
import { EmbeddingModule } from '../../core/ai/embeddings/embedding.module';
import { AI_CHAT_REDIS } from './ai-chat.constants';
import { AiReadOnlyConnection } from './ai-read-only-connection';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChatLog, ProductEmbedding]), // 기본 커넥션(쓰기용)
    TypeOrmModule.forFeature([ProductChatView], 'aiReadOnly'), // 읽기전용 커넥션
    AiModule,
    EmbeddingModule,
    ConfigModule,
  ],
  controllers: [AiChatController],
  providers: [
    AiChatService,
    ProductEmbeddingIndexService,
    AiReadOnlyConnection,
    {
      provide: AI_CHAT_REDIS,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        new Redis({
          host: configService.get<string>('redis.host'),
          port: configService.get<number>('redis.port'),
        }),
    },
  ],
})
// UserModule / OrderModule / PaymentModule은 여기 절대 import하지 않습니다 — 코드 레벨 방어선.
export class AiChatModule {}
