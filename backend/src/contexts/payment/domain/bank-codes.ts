// 토스페이먼츠 은행 코드(https://docs.tosspayments.com/codes/org-codes)입니다. 응답의
// virtualAccount.bankCode는 2자리 코드로 오고, 환불계좌(refundReceiveAccount.bank)도 이
// 코드로 보냅니다. 프론트의 환불계좌 은행 선택 목록(frontend/src/lib/bank-codes.ts)과
// 같은 값을 유지해야 합니다.
export const BANK_NAMES: Record<string, string> = {
  '39': '경남은행',
  '34': '광주은행',
  '12': '단위농협',
  '32': '부산은행',
  '45': '새마을금고',
  '64': '산림조합',
  '88': '신한은행',
  '48': '신협',
  '27': '씨티은행',
  '20': '우리은행',
  '71': '우체국예금보험',
  '50': '저축은행중앙회',
  '37': '전북은행',
  '35': '제주은행',
  '90': '카카오뱅크',
  '89': '케이뱅크',
  '92': '토스뱅크',
  '81': '하나은행',
  '54': 'HSBC은행',
  '03': 'IBK기업은행',
  '06': 'KB국민은행',
  '31': 'iM뱅크(대구)',
  '02': 'KDB산업은행',
  '11': 'NH농협은행',
  '23': 'SC제일은행',
  '07': 'Sh수협은행',
};

export const BANK_CODES = Object.keys(BANK_NAMES);

export const bankName = (code: string | null | undefined): string =>
  (code && BANK_NAMES[code]) || code || '';
