import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateReviewDto } from './create-review.dto';

const basePayload = { productId: 'product-1', rating: 5 };

describe('CreateReviewDto - content 길이 검증', () => {
  it('1000자를 넘지 않으면 통과한다', async () => {
    const dto = plainToInstance(CreateReviewDto, { ...basePayload, content: '가'.repeat(1000) });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('1000자를 넘으면 거부된다', async () => {
    const dto = plainToInstance(CreateReviewDto, { ...basePayload, content: '가'.repeat(1001) });

    const errors = await validate(dto);

    expect(errors.find((error) => error.property === 'content')).toBeDefined();
  });
});
