import 'reflect-metadata';
import { join } from 'path';
import { DataSource } from 'typeorm';

// TypeORM CLI(npm run migration:*)용 데이터소스입니다. 앱 실행 시에는 app.module.ts의 설정이
// 쓰이고, 거기서도 migrationsRun으로 같은 마이그레이션이 자동 실행됩니다.
export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USER ?? 'gumato',
  password: process.env.DB_PASSWORD ?? 'gumato',
  database: process.env.DB_NAME ?? 'gumato',
  entities: [
    join(
      __dirname,
      '..',
      'contexts',
      '**',
      'domain',
      `*.entity.${__filename.endsWith('.ts') ? 'ts' : 'js'}`,
    ),
  ],
  migrations: [join(__dirname, 'migrations', `*.${__filename.endsWith('.ts') ? 'ts' : 'js'}`)],
  synchronize: false,
  timezone: '+09:00',
});
