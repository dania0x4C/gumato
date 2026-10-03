import { Module } from '@nestjs/common';
import { AI_CLIENT } from './ai.interface';
import { ConsoleAiClientService } from './console-ai-client.service';
import { AnthropicAiClientService } from './anthropic-ai-client.service';

@Module({
  providers: [ConsoleAiClientService, { provide: AI_CLIENT, useClass: AnthropicAiClientService }],
  exports: [AI_CLIENT],
})
export class AiModule {}
