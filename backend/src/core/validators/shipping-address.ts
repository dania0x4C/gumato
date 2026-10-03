import { registerDecorator, ValidationOptions } from 'class-validator';

// 주문 화면은 배송지를 "[우편번호] 기본주소 상세주소" 한 줄로 합쳐 보냅니다. 그런데 우편번호·
// 기본주소 칸은 주소 검색으로만 채워지는 읽기 전용 입력이라, 브라우저의 required 검사가
// 적용되지 않습니다(HTML 명세상 readonly 입력은 제약 검증 대상에서 빠짐). 그래서 주소 검색을
// 하지 않아도 "[]" 같은 값이 그대로 넘어와 @IsNotEmpty를 통과하던 문제가 있었습니다.
// - "[" 로 시작하면(주문 화면 형식) 5자리 우편번호와 기본주소가 반드시 있어야 합니다.
// - 그 외 형식(직접 API 호출 등)은 최소한 의미 있는 길이의 주소인지만 확인합니다.
const FORM_ADDRESS_PATTERN = /^\[(\d{5})\]\s*(\S.*)$/;
const MIN_ADDRESS_LENGTH = 5;

export const isValidShippingAddress = (value: unknown): boolean => {
  if (typeof value !== 'string') {
    return false;
  }
  const address = value.trim();
  if (address.startsWith('[')) {
    const match = FORM_ADDRESS_PATTERN.exec(address);
    return !!match && match[2].trim().length >= MIN_ADDRESS_LENGTH;
  }
  return address.replace(/\s/g, '').length >= MIN_ADDRESS_LENGTH;
};

export const IsShippingAddress = (validationOptions?: ValidationOptions) =>
  function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isShippingAddress',
      target: object.constructor,
      propertyName,
      options: {
        message: '주소 검색으로 우편번호와 기본주소를 입력해주세요.',
        ...validationOptions,
      },
      validator: { validate: isValidShippingAddress },
    });
  };
