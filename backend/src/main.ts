import './instrument';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './core/filters/http-exception.filter';
import { requestContextMiddleware } from './core/context/request-context.middleware';
import { isPublicDeployment } from './core/config/deployment.util';

async function bootstrap(): Promise<void> {
  // rawBody: 토스 웹훅 서명(HMAC)은 파싱 전 원문 그대로를 기준으로 계산되므로 원문을 보관합니다.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const configService = app.get(ConfigService);

  // 기본값(또는 빈 값) 시크릿으로 서명된 토큰은 누구나 위조할 수 있어(관리자 토큰 포함),
  // 공개 배포에서는 기동 자체를 막습니다. NODE_ENV만 보면 운영에서 development로 남아 있을 때
  // 이 검사가 꺼지므로, 프론트 주소가 https인지도 함께 봅니다(isPublicDeployment).
  const jwtSecret = configService.get<string>('jwt.secret') ?? '';
  if (isPublicDeployment(configService) && (jwtSecret === 'change-me' || jwtSecret.trim() === '')) {
    throw new Error('JWT_SECRET이 기본값입니다. 운영 환경에서는 반드시 별도의 값을 설정하세요.');
  }

  // 배포 때마다 컨테이너가 교체되면서 SIGTERM을 받습니다. 종료 훅이 없으면 처리 중이던
  // 요청(주문 생성 등)이 응답 없이 끊깁니다 — 트랜잭션은 롤백되어 데이터는 안전하지만 그 순간
  // 주문하던 고객은 오류를 봅니다. 종료 훅을 켜면 새 요청 수신을 멈추고 진행 중인 요청을
  // 마친 뒤 DB 커넥션 등을 닫고 종료합니다(Node 20의 server.close()는 유휴 keep-alive
  // 연결을 스스로 정리하므로 별도 강제 종료 옵션 없이도 종료가 지연되지 않습니다).
  app.enableShutdownHooks();

  // 리버스 프록시(nginx/ALB 등) 뒤에 배포된 경우에만 활성화합니다.
  // 그래야 req.ip가 프록시 주소가 아닌 실제 클라이언트 IP를 가리켜서
  // ThrottlerGuard의 IP 기반 rate limiting이 올바르게 동작합니다.
  if (configService.get<boolean>('app.trustProxy')) {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cookieParser());
  app.use(requestContextMiddleware);
  app.enableCors({ origin: configService.get<string>('app.frontendUrl'), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const port = configService.get<number>('app.port') ?? 3000;
  await app.listen(port);
}

bootstrap();
