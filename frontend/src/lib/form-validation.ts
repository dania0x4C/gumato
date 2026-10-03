// 회원가입·주문 입력값 검증 규칙입니다. 백엔드 DTO(class-validator)와 같은 규칙을 화면에서
// 먼저 적용해, 잘못된 입력이 서버까지 가기 전에 어떤 칸을 고쳐야 하는지 바로 보여줍니다.
// 서버도 같은 규칙으로 다시 막으므로(최종 방어선) 이 파일은 사용자 경험을 위한 1차 검증입니다.
// 규칙을 바꾸면 backend/src/core/validators/password-policy.ts, shipping-address.ts,
// create-order.dto.ts도 함께 바꿔야 합니다.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
const BCRYPT_MAX_BYTES = 72;
export const NAME_MAX_LENGTH = 30;
export const ADDRESS_MAX_LENGTH = 255;
// 상세주소 입력칸 길이 상한입니다. 우편번호·기본주소와 합쳐도 서버 상한(255자)을 넘지 않게 둡니다.
export const DETAIL_ADDRESS_MAX_LENGTH = 100;
// 배송 메시지(선택) 길이 상한입니다. 서버 CreateOrderDto와 같습니다.
export const DELIVERY_MESSAGE_MAX_LENGTH = 100;
export const KOREAN_PHONE_PATTERN = /^0\d{1,2}-?\d{3,4}-?\d{4}$/;
const ZONECODE_PATTERN = /^\d{5}$/;

export const PASSWORD_RULE_TEXT = `영문과 숫자를 포함해 ${PASSWORD_MIN_LENGTH}~${PASSWORD_MAX_LENGTH}자(공백 불가)`;

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

// UTF-8 바이트 수입니다(TextEncoder는 jsdom 테스트 환경에 없어 직접 계산합니다).
const utf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
};

export const validatePassword = (password: string): string | null => {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `비밀번호는 ${PASSWORD_MAX_LENGTH}자 이하여야 합니다.`;
  }
  if (!/[A-Za-z]/.test(password)) {
    return '비밀번호에 영문자를 1자 이상 포함해주세요.';
  }
  if (!/\d/.test(password)) {
    return '비밀번호에 숫자를 1자 이상 포함해주세요.';
  }
  if (/\s/.test(password)) {
    return '비밀번호에는 공백을 사용할 수 없습니다.';
  }
  if (utf8ByteLength(password) > BCRYPT_MAX_BYTES) {
    return '비밀번호가 너무 깁니다.';
  }
  return null;
};

export const validateName = (name: string): string | null => {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return '이름은 2자 이상이어야 합니다.';
  }
  if (trimmed.length > NAME_MAX_LENGTH) {
    return `이름은 ${NAME_MAX_LENGTH}자 이하여야 합니다.`;
  }
  return null;
};

export interface OrderFormInput {
  itemCount: number;
  recipientName: string;
  recipientPhone: string;
  zonecode: string;
  baseAddress: string;
  detailAddress: string;
  paymentMethod: 'BANK_TRANSFER' | 'CARD';
  depositorName: string;
  agreedToPolicy: boolean;
}

export const buildShippingAddress = (
  zonecode: string,
  baseAddress: string,
  detailAddress: string,
): string => `[${zonecode.trim()}] ${baseAddress.trim()} ${detailAddress.trim()}`.trim();

export type OrderFormField =
  | 'items'
  | 'recipientName'
  | 'recipientPhone'
  | 'address'
  | 'depositorName'
  | 'agreedToPolicy';

// 어떤 입력칸의 문제인지 함께 돌려줘서, 화면이 폼 맨 아래가 아니라 해당 칸 바로 아래에
// 안내 문구를 띄울 수 있게 합니다.
export interface FieldError<Field extends string> {
  field: Field;
  message: string;
}

// 주문하기 버튼을 눌렀을 때 서버 호출 전에 확인합니다. 우편번호·기본주소 칸은 주소 검색으로만
// 채워지는 읽기 전용 입력이라 브라우저의 required 검사가 적용되지 않아(HTML 명세상 readonly
// 입력은 제약 검증에서 빠짐), 여기서 직접 확인하지 않으면 주소 없이 주문이 넘어갑니다.
export const validateOrderForm = (input: OrderFormInput): FieldError<OrderFormField> | null => {
  if (input.itemCount === 0) {
    return { field: 'items', message: '주문할 상품이 없습니다. 장바구니를 확인해주세요.' };
  }
  const recipientName = input.recipientName.trim();
  if (!recipientName) {
    return { field: 'recipientName', message: '받는 분 이름을 입력해주세요.' };
  }
  if (recipientName.length > NAME_MAX_LENGTH) {
    return {
      field: 'recipientName',
      message: `받는 분 이름은 ${NAME_MAX_LENGTH}자 이하로 입력해주세요.`,
    };
  }
  if (!KOREAN_PHONE_PATTERN.test(input.recipientPhone.trim())) {
    return {
      field: 'recipientPhone',
      message: '올바른 전화번호 형식이 아닙니다. (예: 010-1234-5678)',
    };
  }
  if (!ZONECODE_PATTERN.test(input.zonecode.trim()) || !input.baseAddress.trim()) {
    return { field: 'address', message: '주소 검색 버튼을 눌러 우편번호와 기본주소를 입력해주세요.' };
  }
  if (
    buildShippingAddress(input.zonecode, input.baseAddress, input.detailAddress).length >
    ADDRESS_MAX_LENGTH
  ) {
    return { field: 'address', message: '배송지 주소가 너무 깁니다. 상세주소를 줄여주세요.' };
  }
  if (input.paymentMethod === 'BANK_TRANSFER' && !input.depositorName.trim()) {
    return { field: 'depositorName', message: '무통장 입금자명을 입력해주세요.' };
  }
  if (!input.agreedToPolicy) {
    return { field: 'agreedToPolicy', message: '환불정책(청약철회 제한 안내)에 동의해주세요.' };
  }
  return null;
};
