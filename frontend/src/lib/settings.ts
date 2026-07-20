import { SERVER_API_BASE_URL, SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from './constants';

export interface ShippingSettings {
  shippingFee: number;
  freeShippingThreshold: number;
}

// 배송비/무료배송기준은 관리자가 화면에서 바꿀 수 있는 값이라(설정 화면 참고)
// 빌드 시점에 고정되는 NEXT_PUBLIC_* 상수 대신 매 요청마다 서버에서 최신값을
// 가져옵니다. 조회에 실패하면(백엔드 일시 장애 등) 결제 미리보기가 아예 깨지는
// 대신, 마지막으로 알려진 기본값(NEXT_PUBLIC_*)으로 대체합니다 — 실제 배송비는
// 어차피 주문 생성 시 서버가 다시 계산하므로 이 값은 미리보기 용도입니다.
export async function getShippingSettings(): Promise<ShippingSettings> {
  try {
    const response = await fetch(`${SERVER_API_BASE_URL}/api/settings`, { cache: 'no-store' });
    if (!response.ok) {
      return { shippingFee: SHIPPING_FEE, freeShippingThreshold: FREE_SHIPPING_THRESHOLD };
    }
    return await response.json();
  } catch {
    return { shippingFee: SHIPPING_FEE, freeShippingThreshold: FREE_SHIPPING_THRESHOLD };
  }
}
