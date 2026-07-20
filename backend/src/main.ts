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

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);

  const isProduction = configService.get<string>('app.nodeEnv') === 'production';
  if (isProduction && configService.get<string>('jwt.secret') === 'change-me') {
    throw new Error('JWT_SECRET이 기본값입니다. 운영 환경에서는 반드시 별도의 값을 설정하세요.');
  }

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
