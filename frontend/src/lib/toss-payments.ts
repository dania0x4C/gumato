// 토스페이먼츠 결제창 v2 SDK: https://docs.tosspayments.com/sdk/v2/js
// 카드번호 등 결제수단 정보는 토스 결제창이 토스 서버로 직접 전달하므로, 우리 서버/프론트
// 코드는 카드 정보를 절대 다루지 않습니다. 키는 "API 개별 연동 키"의 클라이언트 키
// (test_ck_/live_ck_)를 씁니다(결제위젯 연동 키 gck와 다름).

export type TossPaymentMethod = 'CARD' | 'VIRTUAL_ACCOUNT';

// 서버(POST /api/payments)가 정해서 내려주는 결제창 값입니다. 금액·주문 ID를 프론트에서
// 계산하지 않으므로 화면에서 조작된 값으로 결제가 시작되지 않습니다.
export interface TossCheckout {
  orderId: string;
  amount: number;
  orderName: string;
  customerName: string;
  customerEmail: string | null;
  customerMobilePhone: string;
  virtualAccountValidHours: number;
  // 복합 과세 상점인데 전 품목 면세일 때만 서버가 넣어줍니다.
  taxFreeAmount?: number;
}

interface TossPaymentInstance {
  requestPayment(params: Record<string, unknown>): Promise<void>;
}

interface TossPaymentsInstance {
  payment(options: { customerKey: string }): TossPaymentInstance;
}

interface TossPaymentsFactory {
  (clientKey: string): TossPaymentsInstance;
  ANONYMOUS: string;
}

declare global {
  interface Window {
    TossPayments?: TossPaymentsFactory;
  }
}

const SCRIPT_SRC = 'https://js.tosspayments.com/v2/standard';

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
      reject(new Error('결제 서비스를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export function isOnlinePaymentAvailable(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY);
}

// 테스트 키로 빌드됐는지 여부입니다. 테스트 결제는 실제 돈이 오가지 않으므로 화면에 알립니다.
export function isTestPaymentMode(): boolean {
  return (process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? '').startsWith('test_');
}

// 토스 결제창을 엽니다. 결제를 마치면 successUrl(/payments/toss/success)로, 고객이 닫거나
// 실패하면 failUrl로 브라우저가 이동하므로 정상 흐름에서는 이 함수가 반환되지 않습니다.
// 결제창을 열지 못했을 때(스크립트 로드 실패 등)만 에러가 발생합니다.
export async function requestTossPayment(
  method: TossPaymentMethod,
  checkout: TossCheckout,
): Promise<void> {
  const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;
  if (!clientKey) {
    throw new Error('온라인 결제가 아직 설정되지 않았습니다.');
  }
  await loadTossPaymentsScript();
  const factory = window.TossPayments!;
  // 저장된 카드(빌링) 기능을 쓰지 않으므로 고객 식별키 대신 비회원(ANONYMOUS)으로 엽니다.
  const payment = factory(clientKey).payment({ customerKey: factory.ANONYMOUS });

  const origin = window.location.origin;
  const common = {
    amount: { currency: 'KRW', value: checkout.amount },
    orderId: checkout.orderId,
    orderName: checkout.orderName,
    customerName: checkout.customerName,
    customerEmail: checkout.customerEmail ?? undefined,
    customerMobilePhone: checkout.customerMobilePhone || undefined,
    taxFreeAmount: checkout.taxFreeAmount,
    successUrl: `${origin}/payments/toss/success`,
    failUrl: `${origin}/payments/toss/fail`,
  };

  if (method === 'VIRTUAL_ACCOUNT') {
    await payment.requestPayment({
      ...common,
      method: 'VIRTUAL_ACCOUNT',
      virtualAccount: {
        // 가상계좌(현금) 결제는 현금영수증 발급 대상이라 결제창에서 고객이 신청할 수 있게 둡니다.
        cashReceipt: { type: '소득공제' },
        useEscrow: false,
        validHours: checkout.virtualAccountValidHours,
      },
    });
    return;
  }

  await payment.requestPayment({
    ...common,
    method: 'CARD',
    card: { useEscrow: false, flowMode: 'DEFAULT' },
  });
}
