import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrderDto } from './create-order.dto';

const basePayload = {
  items: [{ productId: 'product-1', quantity: 1 }],
  recipientName: '홍길동',
  shippingAddress: '서울시 어딘가',
};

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
