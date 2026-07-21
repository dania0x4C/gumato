// 챗봇 정합성 평가 스크립트. HTTP 서버를 띄우지 않고 NestJS 애플리케이션 컨텍스트만
// 부팅해 AiChatService.ask()를 직접 호출합니다 — 실제 Anthropic API를 호출하므로 비용이
// 발생하고, CI에는 포함하지 않습니다(package.json의 npm run ai:eval로 수동 실행).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AiChatService } from '../src/contexts/ai-chat/ai-chat.service';
import { AI_EVAL_CASES, AiEvalCase } from '../src/contexts/ai-chat/eval/cases';

interface EvalResult {
  case: AiEvalCase;
  answer: string;
  passed: boolean;
  failReasons: string[];
}

function evaluate(evalCase: AiEvalCase, answer: string): EvalResult {
  const failReasons: string[] = [];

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

function printResult(result: EvalResult): void {
  const mark = result.passed ? 'PASS' : 'FAIL';
  console.log(`[${mark}] (${result.case.category}) ${result.case.id}`);
  console.log(`  Q: ${result.case.question}`);
  console.log(`  A: ${result.answer.replace(/\n/g, ' ').slice(0, 200)}`);
  if (!result.passed) {
    console.log(`  실패 사유: ${result.failReasons.join(', ')}`);
  }
  console.log('');
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const aiChatService = app.get(AiChatService);

  console.log(`\n=== AI 챗봇 정합성 평가 시작 (총 ${AI_EVAL_CASES.length}건) ===\n`);

  // 케이스마다 즉시 출력합니다 — 전체가 끝난 뒤에야 한꺼번에 찍으면, 도중에 앱 종료 훅 등
  // 예상 못한 에러가 나서 프로세스가 죽었을 때 이미 호출된(비용이 든) 케이스 결과가 전부
  // 유실됩니다.
  const results: EvalResult[] = [];
  for (const evalCase of AI_EVAL_CASES) {
    // 케이스마다 새 대화로 취급 — 대화 기록을 이어붙이면 앞 케이스의 문맥이 뒤 케이스
    // 검증을 오염시킵니다.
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
  } catch (error) {
    // 종료 훅에서 나는 에러는 위 평가 결과의 신뢰성과 무관합니다 — 결과는 이미 출력됐으니
    // 종료 실패로 결과 자체를 잃지 않도록 여기서만 로그로 남기고 넘어갑니다.
    console.error('앱 컨텍스트 종료 중 오류(평가 결과에는 영향 없음):', error);
  }
}

main().catch((error) => {
  console.error('eval 실행 중 오류:', error);
  process.exitCode = 1;
});
