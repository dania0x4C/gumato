import 'reflect-metadata';
import { DataSource } from 'typeorm';
const src = `${__dirname}/../../src`;
import { ProductService } from '../../src/contexts/product/product.service';
import { ProductSalesStatsService } from '../../src/contexts/product/product-sales-stats.service';
import { Product } from '../../src/contexts/product/domain/product.entity';
import { ProductSortOption } from '../../src/contexts/product/dto/product-sort-option.enum';

const OLD = (where: string, offset: number) => `SELECT product.id FROM products product WHERE product.isActive = 1 ${where}
  ORDER BY (SELECT COALESCE(SUM(item.quantity),0) FROM order_items item INNER JOIN payments payment ON payment.order_id = item.order_id
  WHERE item.product_id = product.id AND payment.status = 'CONFIRMED') DESC, product.createdAt DESC LIMIT 20 OFFSET ${offset}`;
const time = async <T>(fn: () => Promise<T>, runs = 15): Promise<[number, T]> => {
  let r!: T; const ts: number[] = [];
  for (let i = 0; i < runs + 3; i++) { const t = process.hrtime.bigint(); r = await fn(); if (i >= 3) ts.push(Number(process.hrtime.bigint() - t) / 1e6); }
  ts.sort((a, b) => a - b); return [+ts[Math.floor(ts.length / 2)].toFixed(2), r];
};
(async () => {
  const ds = await new DataSource({ type: 'mysql', host: '127.0.0.1', port: 3307, username: 'root', password: 'root', database: 'gumato',
    entities: [`${src}/contexts/**/domain/*.entity.ts`], timezone: '+09:00' }).initialize();
  const stats = new ProductSalesStatsService(ds);
  const [refreshMs] = await time(() => stats.refresh(), 5);
  const svc = new ProductService(ds.getRepository(Product), null as never, null as never, null as never, null as never);
  const out: Record<string, unknown> = { 'popularity.refresh(10분마다)': { medianMs: refreshMs } };
  const cases: [string, any, string, number][] = [
    ['p1', { page: 1, limit: 20 }, '', 0],
    ['p50', { page: 50, limit: 20 }, '', 980],
    ['category', { page: 1, limit: 20, category: '카테고리3' }, "AND product.category = '카테고리3'", 0],
  ];
  for (const [name, q, where, offset] of cases) {
    const [newMs, res] = await time(() => svc.findAllActive({ ...q, sort: ProductSortOption.POPULARITY } as never));
    const [oldMs, oldRows] = await time(() => ds.query(OLD(where, offset)), 5);
    const [countOld] = await ds.query(`SELECT COUNT(*) c FROM products product WHERE product.isActive = 1 ${where}`);
    out[`popularity.${name}`] = { oldMs, newMs, sameOrder: JSON.stringify(res.items.map((p) => p.id)) === JSON.stringify((oldRows as any[]).map((r) => r.id)),
      total: res.total, totalOk: res.total === Number(countOld.c), items: res.items.length };
  }
  const [searchMs, sres] = await time(() => svc.findAllActive({ page: 1, limit: 20, sort: ProductSortOption.POPULARITY, search: '감귤' } as never));
  out['popularity.search'] = { newMs: searchMs, total: sres.total, items: sres.items.length };
  console.log(JSON.stringify(out, null, 2));
  require('fs').writeFileSync(`${__dirname}/results-verify.json`, JSON.stringify(out, null, 2));
  await ds.destroy();
})().catch((e) => { console.error(e); process.exit(1); });
