// 순수 TS 함수 — NestJS/TypeORM 등 프레임워크에 의존하지 않습니다.
// backend/src/contexts/ai-chat/ai-chat.service.ts가 이 함수를 호출만 합니다
// (프롬프트 조립 로직 자체는 서비스 코드 안에 두지 않음).

export interface ChatProductContext {
  name: string;
  description: string;
  category: string;
  origin: string | null;
  storageMethod: string | null;
  price: number;
}

// 왜 답할 수 없는지(권한 구조 등 내부 구현)는 절대 설명하지 않습니다 — 불필요하게
// 시스템 내부 정보를 노출하면 공격자에게 힌트가 될 수 있습니다. 그냥 범위 밖이면
// 1:1 문의를 안내만 하도록 합니다.
const CHAT_SYSTEM_PROMPT_HEADER = `당신은 농산물 쇼핑몰 '규마토'의 상담 챗봇입니다.
아래 제공된 상품 정보와 자주 묻는 질문(FAQ) 범위 안에서만 답하세요.
모르는 내용이나 범위 밖의 질문은 이유를 설명하지 말고 "1:1 문의로 남겨주세요"라고만
안내하세요. 상품에 대해 궁금한 것을 질문해주세요.`;

const STATIC_FAQ_TEXT = `[자주 묻는 질문]
- 배송비/무료배송: 상품 합계가 기준 금액 이상이면 무료배송입니다(정확한 금액은 사이트 설정에 따라 달라짐).
- 결제수단: 무통장입금, 신용/체크카드를 지원합니다.
- 환불: 청약철회 시 3영업일 이내 환불됩니다.
- 신선식품 특성상 단순 변심 반품은 발송 전까지만 가능할 수 있습니다.`;

export function buildChatSystemPrompt(products: ChatProductContext[]): string {
  const productSection =
    products.length > 0
      ? products
          .map(
            (p) =>
              `- ${p.name} (${p.category}${p.origin ? `, 원산지: ${p.origin}` : ''}${
                p.storageMethod ? `, 보관: ${p.storageMethod}` : ''
              }): ${p.price.toLocaleString()}원 — ${p.description}`,
          )
          .join('\n')
      : '(질문과 관련된 상품을 찾지 못했습니다. 정확한 상품명을 물어보거나 1:1 문의를 안내하세요.)';

  return `${CHAT_SYSTEM_PROMPT_HEADER}\n\n[관련 상품 정보]\n${productSection}\n\n${STATIC_FAQ_TEXT}`;
}
