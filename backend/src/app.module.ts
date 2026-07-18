import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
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
import { UserModule } from './contexts/user/user.module';
import { ProductModule } from './contexts/product/product.module';
import { OrderModule } from './contexts/order/order.module';
import { PaymentModule } from './contexts/payment/payment.module';
import { ReviewModule } from './contexts/review/review.module';
import { AuditLogModule } from './contexts/audit-log/audit-log.module';
import { AnalyticsModule } from './contexts/analytics/analytics.module';
import { HealthController } from './core/health/health.controller';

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
      ],
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }]),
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
      }),
    }),
    UserModule,
    ProductModule,
    OrderModule,
    PaymentModule,
    ReviewModule,
    AuditLogModule,
    AnalyticsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
