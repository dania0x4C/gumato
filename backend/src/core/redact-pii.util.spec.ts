import { redactPii } from './redact-pii.util';

describe('redactPii', () => {
  it('하이픈이 포함된 전화번호를 가린다', () => {
    expect(redactPii('유효하지 않은 발신번호: 010-1234-5678')).toBe(
      '유효하지 않은 발신번호: [REDACTED]',
    );
  });

  it('하이픈 없는 전화번호(8자리 이상 연속 숫자)를 가린다', () => {
    expect(redactPii('to=01012345678 실패')).toBe('to=[REDACTED] 실패');
  });

  it('이메일 주소를 가린다', () => {
    expect(redactPii('to: customer@example.com is invalid')).toBe('to: [REDACTED] is invalid');
  });

  it('개인정보가 없는 일반 에러 메시지는 그대로 둔다', () => {
    expect(redactPii('bad request')).toBe('bad request');
  });
});
