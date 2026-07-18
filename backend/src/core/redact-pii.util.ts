// 외부 API(솔라피/Resend 등)의 에러 응답 본문을 로그로 남길 때, 응답에 요청 내용이 그대로
// 에코되어(예: 유효하지 않은 수신번호라는 에러 메시지에 그 번호가 포함되는 경우) 고객의
// 전화번호/이메일이 로그에 평문으로 남지 않도록 가립니다.
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const HYPHENATED_PHONE_PATTERN = /\d{2,3}-\d{3,4}-\d{4}/g;
const BARE_DIGIT_RUN_PATTERN = /\d{8,}/g;

export const redactPii = (text: string): string =>
  text
    .replace(EMAIL_PATTERN, '[REDACTED]')
    .replace(HYPHENATED_PHONE_PATTERN, '[REDACTED]')
    .replace(BARE_DIGIT_RUN_PATTERN, '[REDACTED]');
