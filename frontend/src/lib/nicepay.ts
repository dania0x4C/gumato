// 나이스페이먼츠 결제창 JS SDK(Server 승인 모델):
// https://github.com/nicepayments/nicepay-manual/blob/main/api/payment-window-server.md
// 카드번호 등 결제수단 정보는 나이스페이 결제창이 나이스페이 서버로 직접 전달하므로, 우리
// 서버/프론트 코드는 카드 정보를 절대 다루지 않습니다. 결제창은 인증까지만 하고 결과를
// returnUrl(백엔드)로 보내며, 백엔드가 서명·금액을 확인한 뒤 승인하고 결과 페이지로 보냅니다.
import { API_BASE_URL } from '@/lib/constants';

export type OnlinePaymentMethod = 'CARD' | 'VIRTUAL_ACCOUNT';

// 서버(POST /api/payments)가 정해서 내려주는 결제창 값입니다. 금액·주문 ID를 프론트에서
// 계산하지 않으므로 화면에서 조작된 값으로 결제가 시작되지 않습니다.
export interface PgCheckout {
  clientId: string;
  orderId: string;
  amount: number;
  goodsName: string;
  buyerName: string;
  buyerEmail: string | null;
  buyerTel: string;
  vbankHolder: string;
  vbankValidHours: number;
  taxFreeAmt?: number;
  // 결제창 결과를 받을 백엔드 경로(API 주소를 앞에 붙여 returnUrl로 씁니다)
  returnPath: string;
  testMode: boolean;
}

// 결제창 오류 결과입니다. 경우에 따라 담기는 필드가 달라 모두 확인합니다.
interface NicepayErrorResult {
  msg?: string;
  errorMsg?: string;
  resultMsg?: string;
  resultCode?: string;
  errorCode?: string;
}

const describeError = (result: NicepayErrorResult | undefined): string => {
  const message = result?.errorMsg || result?.resultMsg || result?.msg;
  const code = result?.resultCode || result?.errorCode;
  if (!message) {
    return '결제를 진행하지 못했어요. 다시 시도해주세요.';
  }
  return code ? `${message} (${code})` : message;
};

interface AuthNice {
  requestPay(params: Record<string, unknown>): void;
}

declare global {
  interface Window {
    AUTHNICE?: AuthNice;
  }
}

const SCRIPT_SRC = 'https://pay.nicepay.co.kr/v1/js/';

let loadPromise: Promise<void> | null = null;

function loadNicepayScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('브라우저 환경에서만 사용할 수 있습니다.'));
  }
  if (window.AUTHNICE) {
    return Promise.resolve();
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('결제 서비스를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

// 나이스페이 결제창을 엽니다. 결제창이 열리면 바로 반환되고, 결제를 마치면 브라우저가 결과
// 페이지로 이동합니다. 고객이 결제창을 닫거나 결제창에서 오류가 나면 onError가 불립니다.
// 결제창을 열지 못했을 때(스크립트 로드 실패 등)는 에러가 발생합니다.
export async function requestNicepayPayment(
  method: OnlinePaymentMethod,
  checkout: PgCheckout,
  onError?: (message: string) => void,
): Promise<void> {
  if (!checkout.clientId) {
    throw new Error('온라인 결제가 아직 설정되지 않았습니다.');
  }
  await loadNicepayScript();

  const params: Record<
    string,
    string | number | ((result: NicepayErrorResult) => void) | undefined
  > = {
    clientId: checkout.clientId,
    // 카드와 간편결제(카카오페이·네이버페이 등)를 한 화면에 보여줍니다.
    method: method === 'VIRTUAL_ACCOUNT' ? 'vbank' : 'cardAndEasyPay',
    orderId: checkout.orderId,
    amount: checkout.amount,
    goodsName: checkout.goodsName,
    returnUrl: `${API_BASE_URL}${checkout.returnPath}`,
    buyerName: checkout.buyerName,
    buyerTel: checkout.buyerTel || undefined,
    buyerEmail: checkout.buyerEmail ?? undefined,
    taxFreeAmt: checkout.taxFreeAmt,
    fnError: (result: NicepayErrorResult) => {
      // 개발자 확인용으로 원본도 남깁니다(카드번호 등 민감정보는 들어있지 않음).
      console.warn('[nicepay] 결제창 오류', result);
      onError?.(describeError(result));
    },
  };
  if (method === 'VIRTUAL_ACCOUNT') {
    params.vbankHolder = checkout.vbankHolder;
    params.vbankValidHours = checkout.vbankValidHours;
  }
  // SDK는 모든 값을 폼 필드로 그대로 보내므로, 비어있는 값은 "undefined"라는 글자로 전송되어
  // 나이스페이가 거절합니다. 값이 없는 항목은 아예 빼고 보냅니다.
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== ''),
  );
  window.AUTHNICE!.requestPay(cleaned);
}
