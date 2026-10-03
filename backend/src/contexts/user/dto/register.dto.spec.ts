import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';
import { ResetPasswordDto } from './reset-password.dto';
import { LoginDto } from './login.dto';

const valid = {
  email: 'user@example.com',
  password: 'abcd1234',
  name: '홍길동',
  agreedToTerms: true,
};

const errorsOf = async (payload: Record<string, unknown>) =>
  validate(plainToInstance(RegisterDto, { ...valid, ...payload }));
const hasError = (errors: { property: string }[], property: string): boolean =>
  errors.some((error) => error.property === property);

describe('RegisterDto - 비밀번호 정책', () => {
  it('영문+숫자 8자 이상이면 통과한다', async () => {
    expect(await errorsOf({})).toHaveLength(0);
  });

  it.each([
    ['8자 미만', 'abc123'],
    ['숫자만', '12345678'],
    ['영문만', 'abcdefgh'],
    ['공백 포함', 'abcd 1234'],
    ['64자 초과', `a1${'b'.repeat(63)}`],
  ])('%s 비밀번호는 거부한다', async (_label, password) => {
    expect(hasError(await errorsOf({ password }), 'password')).toBe(true);
  });

  it('64자 이내여도 bcrypt 한도(72바이트)를 넘는 한글 비밀번호는 거부한다(뒷부분이 무시되는 문제 방지)', async () => {
    // 한글은 UTF-8로 글자당 3바이트 — 25자 + "a1" = 77바이트
    expect(hasError(await errorsOf({ password: `a1${'가'.repeat(25)}` }), 'password')).toBe(true);
  });

  it('비밀번호 재설정에도 같은 정책을 적용한다', async () => {
    const errors = await validate(
      plainToInstance(ResetPasswordDto, { token: 't', newPassword: '12345678' }),
    );
    expect(hasError(errors, 'newPassword')).toBe(true);
  });

  it('로그인에는 정책을 적용하지 않는다(정책 도입 전 가입자도 로그인 가능)', async () => {
    const errors = await validate(
      plainToInstance(LoginDto, { email: 'old@example.com', password: '12345678' }),
    );
    expect(errors).toHaveLength(0);
  });
});

describe('RegisterDto - 약관 동의', () => {
  it('약관 동의가 없거나 false면 가입을 거부한다(API 직접 호출로 동의 없이 가입하는 것을 차단)', async () => {
    expect(hasError(await errorsOf({ agreedToTerms: undefined }), 'agreedToTerms')).toBe(true);
    expect(hasError(await errorsOf({ agreedToTerms: false }), 'agreedToTerms')).toBe(true);
  });
});

describe('RegisterDto - 이메일/이름 정규화', () => {
  it('이메일은 앞뒤 공백 제거 + 소문자로 정규화한다', async () => {
    const dto = plainToInstance(RegisterDto, { ...valid, email: '  User@Example.COM ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.email).toBe('user@example.com');
  });

  it('로그인 이메일도 같은 방식으로 정규화해 대소문자가 달라도 같은 계정으로 조회된다', () => {
    const dto = plainToInstance(LoginDto, { email: ' USER@example.com', password: 'x' });
    expect(dto.email).toBe('user@example.com');
  });

  it('이름이 공백뿐이거나 30자를 넘으면 거부한다', async () => {
    expect(hasError(await errorsOf({ name: '   ' }), 'name')).toBe(true);
    expect(hasError(await errorsOf({ name: '가'.repeat(31) }), 'name')).toBe(true);
  });
});
