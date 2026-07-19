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

describe('CreateReviewDto - imageUrls 검증', () => {
  const withContent = { ...basePayload, content: '신선해요' };

  it('생략해도 통과한다', async () => {
    const dto = plainToInstance(CreateReviewDto, withContent);

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('3장까지는 통과한다', async () => {
    const dto = plainToInstance(CreateReviewDto, {
      ...withContent,
      imageUrls: [
        'https://cdn.example.com/a.jpg',
        'https://cdn.example.com/b.jpg',
        'https://cdn.example.com/c.jpg',
      ],
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('4장을 넘으면 거부된다', async () => {
    const dto = plainToInstance(CreateReviewDto, {
      ...withContent,
      imageUrls: Array.from({ length: 4 }, (_, i) => `https://cdn.example.com/${i}.jpg`),
    });

    const errors = await validate(dto);

    expect(errors.find((error) => error.property === 'imageUrls')).toBeDefined();
  });

  it('URL 형식이 아니면 거부된다', async () => {
    const dto = plainToInstance(CreateReviewDto, { ...withContent, imageUrls: ['not-a-url'] });

    const errors = await validate(dto);

    expect(errors.find((error) => error.property === 'imageUrls')).toBeDefined();
  });
});
