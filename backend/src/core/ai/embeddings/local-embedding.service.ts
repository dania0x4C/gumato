import { Injectable, Logger } from '@nestjs/common';
import { EmbeddingClient } from './embedding-client.interface';

const MODEL_NAME = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';

interface FeatureExtractionOutput {
  data: Float32Array | number[];
}

type FeatureExtractionPipeline = (
  text: string,
  options: { pooling: 'mean'; normalize: true },
) => Promise<FeatureExtractionOutput>;

// 외부 API가 아니라 백엔드 프로세스 안에서 직접 실행되는 로컬(온디바이스) 임베딩입니다.
// Anthropic은 임베딩 API를 제공하지 않고, 별도 임베딩 API(OpenAI/Voyage 등)를 쓰려면
// API 키·비용이 하나 더 필요합니다 — 지금 카탈로그 규모(수십 개 상품)에서는 벡터 DB나
// 별도 API 없이, 다국어 지원 소형 모델(384차원)을 로컬에서 돌리는 것으로 충분합니다.
// @xenova/transformers는 ESM 전용 패키지입니다. tsconfig의 module이 commonjs라
// TypeScript가 일반 import()를 require()로 downlevel 변환해버려서(ERR_REQUIRE_ESM로
// 실제로 재현됨) 그냥 동적 import()로는 못 불러오고, TS의 정적 분석을 피하기 위해
// new Function으로 감싸 런타임에만 평가되는 진짜 import()를 만들어야 합니다.
const dynamicImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<{ pipeline: (task: string, model: string) => Promise<FeatureExtractionPipeline> }>;

@Injectable()
export class LocalEmbeddingService implements EmbeddingClient {
  private readonly logger = new Logger('Embedding');
  private extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

  private async getExtractor(): Promise<FeatureExtractionPipeline> {
    if (!this.extractorPromise) {
      this.logger.log(`임베딩 모델(${MODEL_NAME}) 로딩 중... (최초 1회, 다운로드될 수 있음)`);
      this.extractorPromise = dynamicImport('@xenova/transformers').then(({ pipeline }) =>
        pipeline('feature-extraction', MODEL_NAME),
      );
    }
    return this.extractorPromise;
  }

  async embed(text: string): Promise<number[]> {
    const extractor = await this.getExtractor();
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
  }
}
