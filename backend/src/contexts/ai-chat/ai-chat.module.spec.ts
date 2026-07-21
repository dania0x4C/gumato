import { AiChatModule } from './ai-chat.module';

// 화이트박스 보안 테스트: AiChatModule이 User/Order/Payment 관련 모듈을 import하지
// 않는지 모듈 메타데이터를 직접 검사합니다. 코드가 바뀌어도 이 경계가 깨지면 이 테스트가
// 즉시 실패합니다 — "챗봇은 회원/주문/결제 데이터에 접근할 방법이 없다"는 설계를
// 리팩터링 이후에도 계속 보장하기 위한 회귀 방지 테스트입니다.
describe('AiChatModule 의존성 격리', () => {
  it('User/Order/Payment 관련 모듈을 import하지 않는다', () => {
    const imports: unknown[] = Reflect.getMetadata('imports', AiChatModule) ?? [];
    const importNames = imports.map((moduleRef) => {
      if (typeof moduleRef === 'function') {
        return moduleRef.name;
      }
      return String(moduleRef);
    });

    const forbidden = ['UserModule', 'OrderModule', 'PaymentModule'];
    for (const name of forbidden) {
      expect(importNames).not.toContain(name);
    }
  });
});
