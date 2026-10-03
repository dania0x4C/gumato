import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrderDto } from './create-order.dto';
import { MAX_ORDER_QUANTITY } from '../../product/dto/product-response.dto';

const basePayload = {
  items: [{ productId: 'product-1', quantity: 1 }],
  recipientName: '홍길동',
  shippingAddress: '서울시 어딘가',
  agreedToRefundPolicy: true,
  recipientPhone: '010-1234-5678',
};

describe('CreateOrderDto - 수량 상한 검증', () => {
  it(`수량이 ${MAX_ORDER_QUANTITY}개면 통과한다`, async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...basePayload,
      items: [{ productId: 'product-1', quantity: MAX_ORDER_QUANTITY }],
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it(`수량이 ${MAX_ORDER_QUANTITY}개를 넘으면(재고가 충분해도) 거부된다`, async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...basePayload,
      items: [{ productId: 'product-1', quantity: MAX_ORDER_QUANTITY + 1 }],
    });
    const errors = await validate(dto, { whitelist: true, forbidUnknownValues: true });
    const itemsError = errors.find((error) => error.property === 'items');
    expect(itemsError).toBeDefined();
  });
});

describe('CreateOrderDto - recipientPhone 형식 검증', () => {
  it.each(['010-1234-5678', '01012345678', '02-123-4567', '031-1234-5678'])(
    '%s 는 올바른 전화번호로 통과한다',
    async (recipientPhone) => {
      const dto = plainToInstance(CreateOrderDto, { ...basePayload, recipientPhone });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    },
  );

  it.each(['not-a-phone', '123', '010-abcd-5678', ''])(
    '%s 는 잘못된 전화번호로 거부된다',
    async (recipientPhone) => {
      const dto = plainToInstance(CreateOrderDto, { ...basePayload, recipientPhone });
      const errors = await validate(dto);
      const phoneError = errors.find((error) => error.property === 'recipientPhone');
      expect(phoneError).toBeDefined();
    },
  );
});

describe('CreateOrderDto - recipientEmail (선택 입력)', () => {
  it('생략해도 통과한다', async () => {
    const dto = plainToInstance(CreateOrderDto, { ...basePayload });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('올바른 이메일이면 통과한다', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...basePayload,
      recipientEmail: 'customer@example.com',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('형식이 잘못되면 거부된다', async () => {
    const dto = plainToInstance(CreateOrderDto, { ...basePayload, recipientEmail: 'not-an-email' });
    const errors = await validate(dto);
    const emailError = errors.find((error) => error.property === 'recipientEmail');
    expect(emailError).toBeDefined();
  });
});

describe('CreateOrderDto - 주문 필수 정보 검증', () => {
  const validateOrder = async (overrides: Record<string, unknown>) => {
    const dto = plainToInstance(CreateOrderDto, { ...basePayload, ...overrides });
    return { dto, errors: await validate(dto) };
  };
  const hasError = (errors: { property: string }[], property: string): boolean =>
    errors.some((error) => error.property === property);

  it('받는 분 이름이 공백뿐이면 거부한다(앞뒤 공백 제거 후 빈 값)', async () => {
    const { errors } = await validateOrder({ recipientName: '   ' });
    expect(hasError(errors, 'recipientName')).toBe(true);
  });

  it('받는 분 이름과 연락처의 앞뒤 공백은 제거해서 저장한다', async () => {
    const { dto, errors } = await validateOrder({
      recipientName: '  홍길동 ',
      recipientPhone: ' 010-1234-5678 ',
    });
    expect(errors).toHaveLength(0);
    expect(dto.recipientName).toBe('홍길동');
    expect(dto.recipientPhone).toBe('010-1234-5678');
  });

  it('주소 검색 없이 넘어온 빈 주소("[]")는 거부한다', async () => {
    const { errors } = await validateOrder({ shippingAddress: '[]' });
    expect(hasError(errors, 'shippingAddress')).toBe(true);
  });

  it('우편번호 없이 상세주소만 있는 주소("[] 101동 202호")도 거부한다', async () => {
    const { errors } = await validateOrder({ shippingAddress: '[] 101동 202호' });
    expect(hasError(errors, 'shippingAddress')).toBe(true);
  });

  it('주소 검색으로 채운 "[우편번호] 기본주소 상세주소" 형식은 통과한다', async () => {
    const { errors } = await validateOrder({
      shippingAddress: '[06236] 서울 강남구 테헤란로 152 101동 202호',
    });
    expect(errors).toHaveLength(0);
  });

  it('DB 컬럼 길이(255자)를 넘는 주소는 500 대신 검증 오류로 거부한다', async () => {
    const { errors } = await validateOrder({
      shippingAddress: `[06236] 서울 강남구 ${'가'.repeat(260)}`,
    });
    expect(hasError(errors, 'shippingAddress')).toBe(true);
  });

  it('환불정책 동의가 없거나 false면 주문을 거부한다(화면 체크박스를 우회한 API 직접 호출 차단)', async () => {
    const { errors: missing } = await validateOrder({ agreedToRefundPolicy: undefined });
    const { errors: notAgreed } = await validateOrder({ agreedToRefundPolicy: false });
    expect(hasError(missing, 'agreedToRefundPolicy')).toBe(true);
    expect(hasError(notAgreed, 'agreedToRefundPolicy')).toBe(true);
  });

  it('주문 확인용 이메일은 앞뒤 공백 제거 + 소문자로 정규화한다', async () => {
    const { dto, errors } = await validateOrder({ recipientEmail: ' Buyer@Example.COM ' });
    expect(errors).toHaveLength(0);
    expect(dto.recipientEmail).toBe('buyer@example.com');
  });
});

describe('CreateOrderDto - deliveryMessage(배송 메시지) 검증', () => {
  it('생략해도 통과한다', async () => {
    const dto = plainToInstance(CreateOrderDto, basePayload);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('앞뒤 공백을 제거하고 100자까지 허용한다', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...basePayload,
      deliveryMessage: `  ${'가'.repeat(100)}  `,
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.deliveryMessage).toBe('가'.repeat(100));
  });

  it('100자를 넘으면 거부한다', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...basePayload,
      deliveryMessage: '가'.repeat(101),
    });
    const errors = await validate(dto);
    expect(errors.find((error) => error.property === 'deliveryMessage')).toBeDefined();
  });
});
