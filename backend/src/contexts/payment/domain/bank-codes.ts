// 나이스페이먼츠 은행 코드(https://github.com/nicepayments/nicepay-manual/blob/main/common/code.md#은행코드)
// 입니다. 3자리 코드이며 가상계좌 응답(vbank.vbankCode)과 환불계좌(refundBankCode)에 씁니다.
// 프론트의 환불계좌 은행 선택 목록(frontend/src/lib/bank-codes.ts)과 같은 값을 유지해야 합니다.
export const BANK_NAMES: Record<string, string> = {
  '039': '경남은행',
  '034': '광주은행',
  '012': '단위농협',
  '031': 'iM뱅크(대구)',
  '032': '부산은행',
  '045': '새마을금고',
  '088': '신한은행',
  '048': '신협',
  '027': '씨티은행',
  '020': '우리은행',
  '071': '우체국',
  '050': '저축은행',
  '037': '전북은행',
  '035': '제주은행',
  '090': '카카오뱅크',
  '089': '케이뱅크',
  '081': '하나은행',
  '003': 'IBK기업은행',
  '004': 'KB국민은행',
  '002': 'KDB산업은행',
  '011': 'NH농협은행',
  '023': 'SC제일은행',
  '007': 'Sh수협은행',
};

export const BANK_CODES = Object.keys(BANK_NAMES);

export const bankName = (code: string | null | undefined): string =>
  (code && BANK_NAMES[code]) || code || '';
