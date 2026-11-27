import { join } from 'path';
import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { ScheduleModule } from '@nestjs/schedule';
import { appConfig } from './core/config/app.config';
import { databaseConfig } from './core/config/database.config';
import { jwtConfig } from './core/config/jwt.config';
import { bankConfig } from './core/config/bank.config';
import { adminConfig } from './core/config/admin.config';
import { orderConfig } from './core/config/order.config';
import { storageConfig } from './core/config/storage.config';
import { inventoryConfig } from './core/config/inventory.config';
import { shippingConfig } from './core/config/shipping.config';
import { notificationConfig } from './core/config/notification.config';
import { emailConfig } from './core/config/email.config';
import { paymentConfig } from './core/config/payment.config';
import { redisConfig } from './core/config/redis.config';
import { aiConfig } from './core/config/ai.config';
import { aiDatabaseConfig } from './core/config/ai-database.config';
import { ProductChatView } from './contexts/ai-chat/domain/product-chat-view.entity';
import { UserModule } from './contexts/user/user.module';
import { ProductModule } from './contexts/product/product.module';
import { OrderModule } from './contexts/order/order.module';
import { PaymentModule } from './contexts/payment/payment.module';
import { ReviewModule } from './contexts/review/review.module';
import { AuditLogModule } from './contexts/audit-log/audit-log.module';
import { AnalyticsModule } from './contexts/analytics/analytics.module';
import { CouponModule } from './contexts/coupon/coupon.module';
import { WishlistModule } from './contexts/wishlist/wishlist.module';
import { SettingsModule } from './contexts/settings/settings.module';
import { InquiryModule } from './contexts/inquiry/inquiry.module';
import { AiChatModule } from './contexts/ai-chat/ai-chat.module';
import { HealthController } from './core/health/health.controller';
import { RedisResilientThrottlerGuard } from './core/guards/redis-resilient-throttler.guard';
import { LoggingInterceptor } from './core/logging/logging.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        appConfig,
        databaseConfig,
        jwtConfig,
        bankConfig,
        adminConfig,
        orderConfig,
        storageConfig,
        inventoryConfig,
        shippingConfig,
        notificationConfig,
        emailConfig,
        paymentConfig,
        redisConfig,
        aiConfig,
        aiDatabaseConfig,
      ],
    }),
    ScheduleModule.forRoot(),
    // rate limit 카운터를 인메모리 대신 Redis에 저장합니다. 인메모리였다면 배포/재시작마다
    // 카운터가 초기화되고, 나중에 백엔드를 여러 인스턴스로 늘리면 인스턴스별로 따로 노는
    // 문제가 있었습니다(로그인 시도 제한 등 보안 목적의 rate limit이 실질적으로 느슨해짐).
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
        storage: new ThrottlerStorageRedisService({
          host: configService.get<string>('redis.host'),
          port: configService.get<number>('redis.port'),
          // Redis 장애 시 요청마다 걸리는 이 전역 가드가 무한정 대기(hang)하지 않도록 빠르게
          // 실패시킵니다. 연결이 끊긴 동안 명령을 큐잉하지 않고 즉시 에러를 던지면,
          // RedisResilientThrottlerGuard가 그 에러를 잡아 fail-open으로 요청을 통과시킵니다.
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          connectTimeout: 3000,
        }),
      }),
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'mysql',
        host: configService.get<string>('database.host'),
        port: configService.get<number>('database.port'),
        username: configService.get<string>('database.user'),
        password: configService.get<string>('database.password'),
        database: configService.get<string>('database.name'),
        autoLoadEntities: true,
        synchronize: configService.get<string>('app.nodeEnv') !== 'production',
        // 운영은 synchronize가 꺼져 있어, 스키마 변경을 마이그레이션으로 반영합니다. 앱이 뜰 때
        // 아직 적용되지 않은 마이그레이션을 자동으로 실행하므로 운영 DB에 수동 작업이 필요
        // 없습니다. 마이그레이션은 이미 적용된 변경을 건너뛰도록(멱등) 작성합니다.
        // 빌드 결과(dist)에는 .d.ts도 생기므로 실행 환경의 확장자만 고릅니다.
        migrations: [
          join(
            __dirname,
            'database',
            'migrations',
            `*.${__filename.endsWith('.ts') ? 'ts' : 'js'}`,
          ),
        ],
        migrationsRun: true,
        // 컨테이너/서버의 시스템 타임존이 보통 UTC라, 이 값이 없으면 날짜/시간 컬럼이
        // UTC 기준으로 저장·조회됩니다. 매출 집계(DATE_FORMAT)와 주문번호 날짜 접두어가
        // 한국 자정 기준이 아니라 UTC 자정 기준으로 계산되는 문제가 있었습니다.
        timezone: '+09:00',
      }),
    }),
    // AI 챗봇 전용 읽기전용 커넥션입니다. entities에 ProductChatView만 등록되어 있어
    // User/Order/Payment 엔티티는 이 커넥션으로 애초에 조회할 방법이 없습니다(코드 레벨
    // 방어선). DB 계정 자체도 이 VIEW에 대한 SELECT 권한만 가지고 있어 이중으로 막혀있습니다.
    TypeOrmModule.forRootAsync({
      name: 'aiReadOnly',
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        // 바깥의 name과 별개로 여기에도 지정해야 합니다. @nestjs/typeorm은 종료 시점에 이
        // 팩토리가 반환한 옵션의 name으로 커넥션을 찾는데, 없으면 기본 커넥션 토큰으로 찾다가
        // "Nest could not find DataSource element" 오류로 app.close()가 실패합니다.
        name: 'aiReadOnly',
        type: 'mysql',
        host: configService.get<string>('aiDatabase.host'),
        port: configService.get<number>('aiDatabase.port'),
        username: configService.get<string>('aiDatabase.user'),
        password: configService.get<string>('aiDatabase.password'),
        database: configService.get<string>('aiDatabase.name'),
        entities: [ProductChatView],
        synchronize: false,
        // 기동 시 연결하지 않습니다 — 이 계정이 없는 DB에서 앱 전체가 기동에 실패하지 않도록
        // 챗봇 첫 요청 때 AiReadOnlyConnection이 연결합니다(실패하면 챗봇만 503).
        manualInitialization: true,
      }),
    }),
    UserModule,
    ProductModule,
    OrderModule,
    PaymentModule,
    ReviewModule,
    AuditLogModule,
    AnalyticsModule,
    CouponModule,
    WishlistModule,
    SettingsModule,
    InquiryModule,
    AiChatModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: RedisResilientThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
