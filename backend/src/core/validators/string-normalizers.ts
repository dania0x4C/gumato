import { Transform } from 'class-transformer';

// 앞뒤 공백을 제거합니다. 검증 데코레이터보다 먼저 적용되므로(ValidationPipe의 transform),
// "   "처럼 공백만 있는 값이 @IsNotEmpty를 통과하던 문제를 막습니다.
export const Trim = (): PropertyDecorator =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

// 이메일은 앞뒤 공백 제거 + 소문자로 통일합니다. DB 콜레이션(utf8mb4_0900_ai_ci)이 대소문자를
// 구분하지 않아 조회/유니크 판정은 이미 같지만, 저장값이 제각각이면 관리자 이메일 목록
// 대조(ADMIN_EMAILS)나 화면 표시가 어긋날 수 있어 입력 단계에서 한 가지 형태로 맞춥니다.
export const NormalizeEmail = (): PropertyDecorator =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));
