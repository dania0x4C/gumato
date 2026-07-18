import { AxiosError } from 'axios';
import { getErrorMessage } from './error-message';

const buildAxiosError = (message: unknown): AxiosError =>
  ({
    isAxiosError: true,
    response: { data: { message } },
  }) as AxiosError;

describe('getErrorMessage', () => {
  it('서버가 문자열 메시지를 반환하면 그대로 사용한다', () => {
    expect(getErrorMessage(buildAxiosError('재고가 부족합니다.'), '기본 메시지')).toBe(
      '재고가 부족합니다.',
    );
  });

  it('서버가 배열 메시지(class-validator 검증 오류)를 반환하면 콤마로 이어붙인다', () => {
    expect(getErrorMessage(buildAxiosError(['이메일을 입력해주세요.', '비밀번호를 입력해주세요.']), '기본 메시지')).toBe(
      '이메일을 입력해주세요., 비밀번호를 입력해주세요.',
    );
  });

  it('axios 에러가 아니면 fallback 메시지를 반환한다', () => {
    expect(getErrorMessage(new Error('네트워크 오류'), '기본 메시지')).toBe('기본 메시지');
  });

  it('axios 에러인데 메시지가 없으면 fallback 메시지를 반환한다', () => {
    expect(getErrorMessage(buildAxiosError(undefined), '기본 메시지')).toBe('기본 메시지');
  });
});
