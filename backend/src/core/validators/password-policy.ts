import { applyDecorators } from '@nestjs/common';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
// bcrypt는 입력의 앞 72바이트만 사용합니다. 한글처럼 글자당 3바이트인 문자가 섞이면
// 64자 이내여도 72바이트를 넘어 뒷부분이 조용히 무시될 수 있어 바이트 기준으로도 막습니다.
const BCRYPT_MAX_BYTES = 72;

const MaxUtf8Bytes = (maxBytes: number, validationOptions?: ValidationOptions) =>
  function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'maxUtf8Bytes',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || Buffer.byteLength(value, 'utf8') <= maxBytes,
      },
    });
  };

// 회원가입·비밀번호 재설정에 쓰는 비밀번호 정책입니다(로그인에는 적용하지 않습니다 — 정책
// 도입 전에 가입한 기존 회원도 그대로 로그인할 수 있어야 하므로).
// 영문+숫자 조합을 요구하는 이유: 길이만 보면 "11111111"처럼 사전 공격에 바로 뚫리는 값도
// 통과합니다. 특수문자까지 강제하면 사용성 대비 보안 이득이 작아(NIST SP 800-63B도 복잡도
// 규칙보다 길이를 권장) 영문/숫자 조합까지만 요구합니다.
export const IsPasswordPolicy = (): PropertyDecorator =>
  applyDecorators(
    IsString({ message: '비밀번호를 입력해주세요.' }),
    MinLength(PASSWORD_MIN_LENGTH, {
      message: `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`,
    }),
    MaxLength(PASSWORD_MAX_LENGTH, {
      message: `비밀번호는 ${PASSWORD_MAX_LENGTH}자 이하여야 합니다.`,
    }),
    Matches(/[A-Za-z]/, { message: '비밀번호에 영문자를 1자 이상 포함해주세요.' }),
    Matches(/\d/, { message: '비밀번호에 숫자를 1자 이상 포함해주세요.' }),
    Matches(/^\S+$/, { message: '비밀번호에는 공백을 사용할 수 없습니다.' }),
    MaxUtf8Bytes(BCRYPT_MAX_BYTES, { message: '비밀번호가 너무 깁니다.' }),
  );
