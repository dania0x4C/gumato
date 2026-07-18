// 토스페이먼츠 결제창(v1 SDK): https://docs.tosspayments.com/guides/v1/payment-window/integration
// 카드번호는 이 스크립트가 토스 서버로 직접 전달하므로, 우리 서버/프론트 코드는
// 카드 정보를 절대 다루지 않습니다.

interface RequestPaymentParams {
  amount: number;
  orderId: string;
  orderName: string;
  customerName?: string;
  successUrl: string;
  failUrl: string;
}

interface TossPaymentsInstance {
  requestPayment(method: string, params: RequestPaymentParams): Promise<void>;
}

declare global {
  interface Window {
    TossPayments?: (clientKey: string) => TossPaymentsInstance;
  }
}

const SCRIPT_SRC = 'https://js.tosspayments.com/v1/payment';

let loadPromise: Promise<void> | null = null;

function loadTossPaymentsScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('브라우저 환경에서만 사용할 수 있습니다.'));
  }
  if (window.TossPayments) {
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
      reject(new Error('카드 결제 서비스를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export function isCardPaymentAvailable(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY);
}

// 성공 시 토스 결제창으로 브라우저가 이동하므로(리다이렉트) 이 함수는 정상 흐름에서는
// 반환되지 않습니다. 팝업 차단 등으로 결제창을 열지 못했을 때만 에러가 발생합니다.
export async function requestCardPayment(params: RequestPaymentParams): Promise<void> {
  const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;
  if (!clientKey) {
    throw new Error('카드 결제가 아직 설정되지 않았습니다.');
  }
  await loadTossPaymentsScript();
  const tossPayments = window.TossPayments!(clientKey);
  await tossPayments.requestPayment('카드', params);
}
