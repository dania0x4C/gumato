import 'reflect-metadata';
import { DataSource } from 'typeorm';
const src = `${__dirname}/../../src`;
const ds = new DataSource({
  type: 'mysql', host: '127.0.0.1', port: 3307, username: 'root', password: 'root', database: 'gumato',
  entities: [`${src}/contexts/**/domain/*.entity.ts`], synchronize: true, timezone: '+09:00',
});
ds.initialize().then(async () => { console.log('synced', ds.entityMetadatas.length); await ds.destroy(); })
  .catch((e) => { console.error(e); process.exit(1); });
