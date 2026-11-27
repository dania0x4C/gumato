// 나이스페이먼츠 API(https://github.com/nicepayments/nicepay-manual) 응답 중 우리가 쓰는
// 필드만 정의합니다. 승인·조회·취소·웹훅이 모두 같은 거래 객체 형태로 옵니다.

export type NicepayStatus =
  'paid' | 'ready' | 'failed' | 'cancelled' | 'partialCancelled' | 'expired';

export interface NicepayCancel {
  tid: string;
  amount: number;
  cancelledAt: string;
  reason: string;
}

export interface NicepayVbank {
  vbankCode: string;
  vbankName: string;
  vbankNumber: string;
  vbankExpDate: string;
  vbankHolder: string;
}

export interface NicepayTransaction {
  // 0000이면 성공입니다. 실패해도 HTTP 200으로 오므로 반드시 이 값을 봐야 합니다.
  resultCode: string;
  resultMsg: string;
  tid: string;
  cancelledTid?: string | null;
  orderId: string;
  ediDate?: string;
  // hex(sha256(tid + amount + ediDate + secretKey))
  signature?: string | null;
  status: NicepayStatus;
  // ISO 8601(예: 2021-10-05T16:56:34.000+0900), 해당 없으면 "0"
  paidAt?: string;
  cancelledAt?: string;
  payMethod?: string;
  amount: number;
  balanceAmt: number;
  vbank?: NicepayVbank | null;
  cancels?: NicepayCancel[] | null;
}

// 결제창이 returnUrl로 보내는 인증 결과(application/x-www-form-urlencoded)입니다.
export interface NicepayAuthResult {
  authResultCode?: string;
  authResultMsg?: string;
  tid?: string;
  clientId?: string;
  orderId?: string;
  amount?: string;
  authToken?: string;
  // hex(sha256(authToken + clientId + amount + secretKey))
  signature?: string;
}

export interface NicepayCancelBody {
  reason: string;
  // 취소 요청마다 고유한 값입니다. 부분취소는 같은 orderId로 다시 보내면 거절되므로
  // 재시도해도 두 번 취소되지 않습니다(멱등키 역할).
  orderId: string;
  cancelAmt?: number;
  taxFreeAmt?: number;
  refundAccount?: string;
  refundBankCode?: string;
  refundHolder?: string;
}
