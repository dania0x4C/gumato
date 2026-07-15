import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { appConfig } from './core/config/app.config';
import { databaseConfig } from './core/config/database.config';
import { jwtConfig } from './core/config/jwt.config';
import { bankConfig } from './core/config/bank.config';
import { adminConfig } from './core/config/admin.config';
import { UserModule } from './contexts/user/user.module';
import { ProductModule } from './contexts/product/product.module';
import { OrderModule } from './contexts/order/order.module';
import { PaymentModule } from './contexts/payment/payment.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, jwtConfig, bankConfig, adminConfig],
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
      }),
    }),
    UserModule,
    ProductModule,
    OrderModule,
    PaymentModule,
  ],
})
export class AppModule {}
