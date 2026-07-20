import { getTrackingUrl, COURIER_NAMES } from './courier-tracking';

describe('getTrackingUrl', () => {
  it('등록된 택배사면 송장번호가 포함된 조회 URL을 반환한다', () => {
    const url = getTrackingUrl('CJ대한통운', '123456789012');

    expect(url).toBe('https://trace.cjlogistics.com/next/tracking.html?wblNo=123456789012');
  });

  it('등록되지 않은(직접 입력한) 택배사면 null을 반환한다', () => {
    const url = getTrackingUrl('동네택배', '123456789012');

    expect(url).toBeNull();
  });

  it('COURIER_NAMES에 있는 모든 택배사에 대해 유효한 URL을 만든다', () => {
    for (const name of COURIER_NAMES) {
      const url = getTrackingUrl(name, '999');
      expect(url).toContain('999');
      expect(url).toMatch(/^https:\/\//);
    }
  });
});
