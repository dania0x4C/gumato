import { ArgumentsHost, BadRequestException, NotFoundException } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { QueryFailedError } from 'typeorm';
import { HttpExceptionFilter } from './http-exception.filter';

jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn() }));

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;

  const buildHost = (url = '/api/products'): ArgumentsHost => {
    jsonMock = jest.fn();
    statusMock = jest.fn().mockReturnValue({ json: jsonMock });
    return {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusMock }),
        getRequest: () => ({ method: 'GET', url }),
      }),
    } as unknown as ArgumentsHost;
  };

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
    (Sentry.captureException as jest.Mock).mockClear();
  });

  it('문자열 응답을 가진 HttpException은 해당 메시지를 그대로 반환한다', () => {
    const host = buildHost();

    filter.catch(new NotFoundException('상품을 찾을 수 없습니다.'), host);

    expect(statusMock).toHaveBeenCalledWith(404);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 404, message: '상품을 찾을 수 없습니다.' }),
    );
  });

  it('배열 메시지를 가진 HttpException(ValidationPipe 등)은 배열을 그대로 반환한다', () => {
    const host = buildHost('/api/orders');

    filter.catch(new BadRequestException(['이름은 필수입니다.', '이메일 형식이 아닙니다.']), host);

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: ['이름은 필수입니다.', '이메일 형식이 아닙니다.'],
      }),
    );
  });

  it('HttpException이 아닌 일반 오류는 500과 함께 내부 정보를 감춘 일반 메시지를 반환한다', () => {
    const host = buildHost();
    const error = new Error('DB connection refused: password=secret');

    filter.catch(error, host);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500, message: '서버 내부 오류가 발생했습니다.' }),
    );
    // 예상치 못한 오류는 Sentry로 보내 운영 중 실시간으로 알 수 있게 합니다.
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });

  it('HttpException이 아닌 일반 오류는 로컬 로그에 스택 트레이스까지 남긴다', () => {
    // Sentry가 꺼져 있는 로컬 개발 환경에서도 원인을 알 수 있어야 합니다.
    const host = buildHost();
    const error = new Error('unexpected failure');

    filter.catch(error, host);

    expect(filter['logger'].error).toHaveBeenCalledWith(expect.any(String), error.stack);
  });

  it('예상된 오류(4xx HttpException)는 Sentry로 보내지 않는다', () => {
    const host = buildHost();

    filter.catch(new NotFoundException('상품을 찾을 수 없습니다.'), host);

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('DB 유니크 제약 위반(동시 요청 경쟁 등)은 500이 아닌 409로, 내부 정보 없이 응답하고 Sentry로 보내지 않는다', () => {
    const host = buildHost('/api/auth/register');
    const duplicateError = new QueryFailedError(
      'INSERT INTO `users` ...',
      [],
      Object.assign(new Error("Duplicate entry 'a@b.com' for key 'IDX_users_email'"), {
        code: 'ER_DUP_ENTRY',
        errno: 1062,
      }),
    );

    filter.catch(duplicateError, host);

    expect(statusMock).toHaveBeenCalledWith(409);
    const body = jsonMock.mock.calls[0][0];
    expect(body.message).not.toContain('Duplicate entry');
    expect(body.message).not.toContain('IDX_');
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('유니크 위반이 아닌 DB 오류는 그대로 500으로 처리한다', () => {
    const host = buildHost();
    const otherDbError = new QueryFailedError(
      'SELECT ...',
      [],
      Object.assign(new Error('Lock wait timeout exceeded'), { code: 'ER_LOCK_WAIT_TIMEOUT' }),
    );

    filter.catch(otherDbError, host);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(Sentry.captureException).toHaveBeenCalled();
  });

  it('응답 본문에 요청 경로와 타임스탬프를 포함한다', () => {
    const host = buildHost('/api/admin/products');

    filter.catch(new BadRequestException('잘못된 요청입니다.'), host);

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/admin/products', timestamp: expect.any(String) }),
    );
  });
});
