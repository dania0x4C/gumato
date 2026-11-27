import { parseTossDate } from './toss-date.util';

describe('parseTossDate', () => {
  it('오프셋이 없는 가상계좌 dueDate는 KST로 해석한다', () => {
    expect(parseTossDate('2026-11-28T23:59:59')?.toISOString()).toBe('2026-11-28T14:59:59.000Z');
  });

  it('오프셋이 있는 값은 그대로 해석한다', () => {
    expect(parseTossDate('2026-11-28T10:00:00+09:00')?.toISOString()).toBe(
      '2026-11-28T01:00:00.000Z',
    );
  });

  it('비어있거나 잘못된 값은 null', () => {
    expect(parseTossDate(null)).toBeNull();
    expect(parseTossDate('not-a-date')).toBeNull();
  });
});
