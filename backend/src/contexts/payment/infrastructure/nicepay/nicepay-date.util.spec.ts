import { parseNicepayDate } from './nicepay-date.util';

describe('parseNicepayDate', () => {
  it('콜론 없는 오프셋(+0900)을 읽는다', () => {
    expect(parseNicepayDate('2021-10-05T16:56:34.000+0900')?.toISOString()).toBe(
      '2021-10-05T07:56:34.000Z',
    );
  });

  it('오프셋이 없으면 KST로 읽는다', () => {
    expect(parseNicepayDate('2026-11-28T23:59:59')?.toISOString()).toBe('2026-11-28T14:59:59.000Z');
  });

  it('해당 없음("0")과 빈 값, 잘못된 값은 null', () => {
    expect(parseNicepayDate('0')).toBeNull();
    expect(parseNicepayDate('')).toBeNull();
    expect(parseNicepayDate(null)).toBeNull();
    expect(parseNicepayDate('not-a-date')).toBeNull();
  });
});
