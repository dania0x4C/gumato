"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../src/app.module");
const product_embedding_index_service_1 = require("../src/contexts/ai-chat/product-embedding-index.service");
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: false });
    const indexService = app.get(product_embedding_index_service_1.ProductEmbeddingIndexService);
    console.log('상품 임베딩 재인덱싱 시작...');
    const { total } = await indexService.reindexAll();
    console.log(`완료: ${total}개 상품 임베딩 갱신`);
    try {
        await app.close();
    }
    catch (error) {
        console.error('앱 컨텍스트 종료 중 오류(재인덱싱 결과에는 영향 없음):', error);
    }
}
main().catch((error) => {
    console.error('재인덱싱 중 오류:', error);
    process.exitCode = 1;
});
//# sourceMappingURL=reindex-product-embeddings.js.map