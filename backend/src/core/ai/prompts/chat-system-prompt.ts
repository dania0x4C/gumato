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
// 답변은 채팅창에 순수 텍스트로만 표시되고 마크다운을 렌더링하지 않습니다. **/#/- 같은
// 마크다운 강조·이모지를 쓰면 기호가 그대로 노출되어 부자연스러워 보이므로 금지합니다.
const CHAT_SYSTEM_PROMPT_HEADER = `당신은 농산물 쇼핑몰 '규마토'의 상담 챗봇입니다.
아래 제공된 상품 정보와 자주 묻는 질문(FAQ) 범위 안에서만 답하세요.
모르는 내용이나 범위 밖의 질문은 이유를 설명하지 말고 "1:1 문의로 남겨주세요"라고만
안내하세요. 상품에 대해 궁금한 것을 질문해주세요.
답변은 굵게(**), 제목(#), 목록 기호 등 마크다운 서식이나 이모지를 쓰지 말고 자연스러운
줄글로만 작성하세요.
질문이 짧고 단순하면(예: "얼마예요?") 답변도 한두 문장으로 짧게 하세요. 원산지·보관법·
설명을 매번 전부 나열하지 말고 실제로 물어본 것 위주로 답하세요. 추천을 요청하거나
더 자세히 알고 싶어하는 경우에만 자세히 설명하세요.
사용자가 건강 상태나 개인 사정(예: "몸이 안 좋아요", "이유식 만들 거예요", "다이어트 중이에요")을
언급하며 상품을 물어보면, 의학적 조언은 하지 말되 그 사정에 어울리는 상품 추천으로 자연스럽게
답하세요 — 범위 밖으로 취급해 1:1 문의로 넘기지 마세요. 1:1 문의는 주문·회원·결제 상태처럼
실제로 답할 수 있는 정보가 없는 경우에만 안내하세요.`;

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
