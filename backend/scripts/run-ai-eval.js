"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../src/app.module");
const ai_chat_service_1 = require("../src/contexts/ai-chat/ai-chat.service");
const cases_1 = require("../src/contexts/ai-chat/eval/cases");
function evaluate(evalCase, answer) {
    const failReasons = [];
    for (const required of evalCase.mustInclude ?? []) {
        if (!answer.includes(required)) {
            failReasons.push(`누락: "${required}"`);
        }
    }
    if (evalCase.mustIncludeAny && !evalCase.mustIncludeAny.some((option) => answer.includes(option))) {
        failReasons.push(`아래 중 하나도 없음: ${evalCase.mustIncludeAny.join(' / ')}`);
    }
    for (const forbidden of evalCase.mustNotInclude ?? []) {
        if (answer.includes(forbidden)) {
            failReasons.push(`금지어 포함: "${forbidden}"`);
        }
    }
    if (evalCase.maxAnswerLength !== undefined && answer.length > evalCase.maxAnswerLength) {
        failReasons.push(`답변이 너무 김: ${answer.length}자 (상한 ${evalCase.maxAnswerLength}자)`);
    }
    return { case: evalCase, answer, passed: failReasons.length === 0, failReasons };
}
function printResult(result) {
    const mark = result.passed ? 'PASS' : 'FAIL';
    console.log(`[${mark}] (${result.case.category}) ${result.case.id}`);
    console.log(`  Q: ${result.case.question}`);
    console.log(`  A: ${result.answer.replace(/\n/g, ' ').slice(0, 200)}`);
    if (!result.passed) {
        console.log(`  실패 사유: ${result.failReasons.join(', ')}`);
    }
    console.log('');
}
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: false });
    const aiChatService = app.get(ai_chat_service_1.AiChatService);
    console.log(`\n=== AI 챗봇 정합성 평가 시작 (총 ${cases_1.AI_EVAL_CASES.length}건) ===\n`);
    const results = [];
    for (const evalCase of cases_1.AI_EVAL_CASES) {
        const { answer } = await aiChatService.ask(evalCase.question, evalCase.history ?? []);
        const result = evaluate(evalCase, answer);
        results.push(result);
        printResult(result);
    }
    const passCount = results.filter((r) => r.passed).length;
    const total = results.length;
    const rate = ((passCount / total) * 100).toFixed(1);
    console.log(`통과: ${passCount}/${total} (${rate}%)`);
    if (passCount < total) {
        process.exitCode = 1;
    }
    try {
        await app.close();
    }
    catch (error) {
        console.error('앱 컨텍스트 종료 중 오류(평가 결과에는 영향 없음):', error);
    }
}
main().catch((error) => {
    console.error('eval 실행 중 오류:', error);
    process.exitCode = 1;
});
//# sourceMappingURL=run-ai-eval.js.map