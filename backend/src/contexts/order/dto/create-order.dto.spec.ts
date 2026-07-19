import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrderDto } from './create-order.dto';
import { MAX_ORDER_QUANTITY } from '../../product/dto/product-response.dto';

const basePayload = {
  items: [{ productId: 'product-1', quantity: 1 }],
  recipientName: '홍길동',
  shippingAddress: '서울시 어딘가',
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
