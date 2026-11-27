import {
  buildShippingAddress,
  normalizeEmail,
  OrderFormInput,
  validateName,
  validateOrderForm,
  validatePassword,
} from './form-validation';

describe('validatePassword', () => {
  it('영문+숫자 8자 이상이면 통과한다', () => {
    expect(validatePassword('abcd1234')).toBeNull();
  });

  it.each([
    ['8자 미만', 'abc123'],
    ['숫자만', '12345678'],
    ['영문만', 'abcdefgh'],
    ['공백 포함', 'abcd 1234'],
    ['한글로 72바이트 초과', `a1${'가'.repeat(25)}`],
  ])('%s이면 오류 메시지를 반환한다', (_label, password) => {
    expect(validatePassword(password)).not.toBeNull();
  });
});

describe('validateName / normalizeEmail', () => {
  it('공백뿐인 이름은 거부한다', () => {
    expect(validateName('   ')).not.toBeNull();
  });

  it('이메일은 앞뒤 공백 제거 + 소문자로 정규화한다', () => {
    expect(normalizeEmail('  User@Example.COM ')).toBe('user@example.com');
  });
});

describe('validateOrderForm', () => {
  const valid: OrderFormInput = {
    itemCount: 1,
    recipientName: '홍길동',
    recipientPhone: '010-1234-5678',
    zonecode: '06236',
    baseAddress: '서울 강남구 테헤란로 152',
    detailAddress: '101동 202호',
    paymentMethod: 'VIRTUAL_ACCOUNT',
    agreedToPolicy: true,
  };

  it('필수 정보가 모두 있으면 통과한다', () => {
    expect(validateOrderForm(valid)).toBeNull();
  });

  it('주소 검색을 하지 않아 우편번호/기본주소가 비어 있으면 막는다', () => {
    const result = validateOrderForm({ ...valid, zonecode: '', baseAddress: '' });
    expect(result?.field).toBe('address');
    expect(result?.message).toContain('주소 검색');
  });

  it('받는 분 이름이 공백뿐이면 막는다', () => {
    expect(validateOrderForm({ ...valid, recipientName: '   ' })?.message).toContain('받는 분 이름');
  });

  it('가상계좌·카드 모두 입금자명 없이 통과한다(가상계좌는 발급 계좌로 입금하면 자동 확인)', () => {
    expect(validateOrderForm({ ...valid, paymentMethod: 'VIRTUAL_ACCOUNT' })).toBeNull();
    expect(validateOrderForm({ ...valid, paymentMethod: 'CARD' })).toBeNull();
  });

  it('환불정책에 동의하지 않으면 막는다', () => {
    expect(validateOrderForm({ ...valid, agreedToPolicy: false })?.message).toContain('환불정책');
  });

  it('장바구니가 비어 있으면 막는다', () => {
    expect(validateOrderForm({ ...valid, itemCount: 0 })?.message).toContain('장바구니');
  });

  it('배송지는 서버 검증 형식("[우편번호] 기본주소 상세주소")으로 합친다', () => {
    expect(buildShippingAddress(' 06236', '서울 강남구 ', ' 101동')).toBe(
      '[06236] 서울 강남구 101동',
    );
  });
});
