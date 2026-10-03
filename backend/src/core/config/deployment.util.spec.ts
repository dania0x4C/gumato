import { ConfigService } from '@nestjs/config';
import { isPublicDeployment } from './deployment.util';
import { buildAccessTokenCookieOptions } from '../../contexts/user/auth-cookie.util';

const configOf = (values: Record<string, string>): ConfigService =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('isPublicDeployment', () => {
  it('NODE_ENV가 production이면 공개 배포로 본다', () => {
    expect(
      isPublicDeployment(
        configOf({ 'app.nodeEnv': 'production', 'app.frontendUrl': 'http://localhost:3001' }),
      ),
    ).toBe(true);
  });

  it('NODE_ENV가 development로 남아 있어도 프론트 주소가 https면 공개 배포로 본다', () => {
    expect(
      isPublicDeployment(
        configOf({ 'app.nodeEnv': 'development', 'app.frontendUrl': 'https://gumato.kro.kr' }),
      ),
    ).toBe(true);
  });

  it('로컬 개발(http://localhost)은 공개 배포가 아니다', () => {
    expect(
      isPublicDeployment(
        configOf({ 'app.nodeEnv': 'development', 'app.frontendUrl': 'http://localhost:3001' }),
      ),
    ).toBe(false);
  });

  it('운영(https)에서는 NODE_ENV와 무관하게 로그인 쿠키에 Secure가 붙는다', () => {
    const options = buildAccessTokenCookieOptions(
      configOf({ 'app.nodeEnv': 'development', 'app.frontendUrl': 'https://gumato.kro.kr' }),
      1000,
    );
    expect(options.secure).toBe(true);
    expect(options.httpOnly).toBe(true);
  });
});
