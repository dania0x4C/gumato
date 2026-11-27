// 비회원은 주문번호가 있어야 주문을 다시 찾을 수 있습니다. 토스 결제창으로 페이지를 떠났다가
// 돌아온 결제 완료 화면에서도 주문번호를 보여주기 위해, 브라우저 탭 세션에만 잠시 보관합니다
// (연락처 등 다른 정보는 저장하지 않음).
const KEY = 'gumato:last-guest-order-number';

export const rememberGuestOrderNumber = (orderNumber: string): void => {
  try {
    window.sessionStorage.setItem(KEY, orderNumber);
  } catch {
    // 시크릿 모드 등에서 저장소를 못 쓰면 문자로 받은 주문번호를 쓰면 됩니다.
  }
};

export const readGuestOrderNumber = (): string | null => {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};
