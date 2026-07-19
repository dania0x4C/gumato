import { generateOrderNumber } from './order-number.util';

describe('generateOrderNumber', () => {
  it('G{YYYYMMDD}-{6자리} 형식으로 생성한다', () => {
    // UTC로는 07-16 15:30이지만 KST(UTC+9)로는 07-17 00:30이라, 날짜 부분은 KST 기준인
    // 20260717이어야 합니다 (UTC 자정 근처 생성 시 날짜가 하루 밀리던 문제의 회귀 테스트).
    const fixedDate = new Date('2026-07-16T15:30:00.000Z');

    const orderNumber = generateOrderNumber(fixedDate);

    expect(orderNumber).toMatch(/^G20260717-[A-Z0-9]{6}$/);
  });

  it('날짜가 다르면 날짜 부분도 다르게 생성한다', () => {
    const orderNumberDay1 = generateOrderNumber(new Date('2026-01-01T00:00:00.000Z'));
    const orderNumberDay2 = generateOrderNumber(new Date('2026-12-31T00:00:00.000Z'));

    expect(orderNumberDay1).toContain('G20260101-');
    expect(orderNumberDay2).toContain('G20261231-');
  });

  it('연속 호출 시 임의 부분이 매번 달라진다 (충돌 가능성을 낮춤)', () => {
    const fixedDate = new Date('2026-07-16T15:30:00.000Z');

    const results = new Set(Array.from({ length: 20 }, () => generateOrderNumber(fixedDate)));

    expect(results.size).toBeGreaterThan(1);
  });
});
