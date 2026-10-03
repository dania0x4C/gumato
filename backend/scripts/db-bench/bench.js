// 사용법: node bench.js <label> — 쿼리별 중앙값/p95(ms)를 출력하고 results-<label>.json에 저장합니다.
// *.current = 변경 전 쿼리, *.new / capped300 / orderById = 변경 후 쿼리(같은 DB에서 함께 측정).
const mysql = require('mysql2/promise');
const fs = require('fs');
const label = process.argv[2] || 'run';
const RUNS = 15, WARM = 3;
const shortQ = '제주 감귤 추천해줘';
const msg = '아이가 먹을 만한 달달한 과일 있을까요? 제사상에 올릴 사과랑 배도 같이 보고 있어요. 카테고리3 상품도 궁금합니다. ';
const longQ = Array.from({ length: 10 }, () => msg).join(' ') + shortQ;           // 일반적인 긴 대화(~10턴)
const maxQ = Array.from({ length: 10 }, () => msg.repeat(Math.ceil(2000 / msg.length)).slice(0, 2000)).join(' ') + shortQ; // DTO 상한
const capQ = maxQ.slice(0, 300); // 변경 후 상한
const ft = 'MATCH(name, description) AGAINST (? IN NATURAL LANGUAGE MODE)';
const popSub = `(SELECT COALESCE(SUM(item.quantity),0) FROM order_items item INNER JOIN payments payment ON payment.order_id = item.order_id WHERE item.product_id = product.id AND payment.status = 'CONFIRMED')`;
const queries = {
  'product.list.newest.p1': ['SELECT * FROM products product WHERE isActive = 1 ORDER BY createdAt DESC LIMIT 20 OFFSET 0'],
  'product.list.newest.p50': ['SELECT * FROM products product WHERE isActive = 1 ORDER BY createdAt DESC LIMIT 20 OFFSET 980'],
  'product.list.category.newest': ["SELECT * FROM products product WHERE isActive = 1 AND category = 'Category3' ORDER BY createdAt DESC LIMIT 20".replace('Category3','카테고리3')],
  'product.list.category.priceAsc': ["SELECT * FROM products product WHERE isActive = 1 AND category = '카테고리3' ORDER BY price ASC LIMIT 20"],
  'product.list.count': ['SELECT COUNT(*) FROM products WHERE isActive = 1'],
  'product.list.category.count': ["SELECT COUNT(*) FROM products WHERE isActive = 1 AND category = '카테고리3'"],
  'product.popularity.current': [`SELECT product.* FROM products product WHERE product.isActive = 1 ORDER BY ${popSub} DESC, product.createdAt DESC LIMIT 20`],
  'product.popularity.category.current': [`SELECT product.* FROM products product WHERE product.isActive = 1 AND product.category = '카테고리3' ORDER BY ${popSub} DESC, product.createdAt DESC LIMIT 20`],
  'product.popularity.new': [`SELECT product.* FROM products product LEFT JOIN product_sales_stats sales ON sales.productId = product.id WHERE product.isActive = 1 ORDER BY COALESCE(sales.soldQuantity,0) DESC, product.createdAt DESC LIMIT 20`, true],
  'product.popularity.category.new': [`SELECT product.* FROM products product LEFT JOIN product_sales_stats sales ON sales.productId = product.id WHERE product.isActive = 1 AND product.category = '카테고리3' ORDER BY COALESCE(sales.soldQuantity,0) DESC, product.createdAt DESC LIMIT 20`, true],
  'audit.list.p1': ['SELECT * FROM admin_audit_logs ORDER BY createdAt DESC LIMIT 20 OFFSET 0'],
  'analytics.revenue.30d': [`SELECT DATE_FORMAT(payment.confirmedAt,'%Y-%m-%d') period, SUM(o.totalAmount), COUNT(DISTINCT o.id) FROM payments payment INNER JOIN orders o ON o.id = payment.order_id WHERE payment.status='CONFIRMED' AND payment.confirmedAt >= NOW() - INTERVAL 30 DAY GROUP BY period ORDER BY period`],
  'analytics.cost.30d': [`SELECT DATE_FORMAT(payment.confirmedAt,'%Y-%m-%d') period, SUM(item.unitCostPrice*item.quantity) FROM order_items item INNER JOIN orders o ON o.id=item.order_id INNER JOIN payments payment ON payment.order_id=o.id WHERE payment.status='CONFIRMED' AND payment.confirmedAt >= NOW() - INTERVAL 30 DAY GROUP BY period`],
  'chat.fulltext.short': [`SELECT * FROM product_chat_view WHERE ${ft} ORDER BY ${ft} DESC LIMIT 30`, false, [shortQ, shortQ]],
  'chat.fulltext.long10turn': [`SELECT * FROM product_chat_view WHERE ${ft} ORDER BY ${ft} DESC LIMIT 30`, false, [longQ, longQ]],
  'chat.fulltext.max': [`SELECT * FROM product_chat_view WHERE ${ft} ORDER BY ${ft} DESC LIMIT 30`, false, [maxQ, maxQ]],
  'chat.category.locate.short': ['SELECT * FROM product_chat_view WHERE LOCATE(category, ?) > 0 LIMIT 30', false, [shortQ]],
  'chat.category.locate.max': ['SELECT * FROM product_chat_view WHERE LOCATE(category, ?) > 0 LIMIT 30', false, [maxQ]],
  'chat.fulltext.capped300': [`SELECT * FROM product_chat_view WHERE ${ft} ORDER BY ${ft} DESC LIMIT 30`, false, [capQ, capQ]],
  'chat.category.locate.capped300.orderById': ['SELECT * FROM product_chat_view product WHERE LOCATE(product.category, ?) > 0 ORDER BY product.id ASC LIMIT 30', false, [capQ]],
  'chat.category.locate.capped300.orderByName(기각안)': ['SELECT * FROM product_chat_view product WHERE LOCATE(product.category, ?) > 0 ORDER BY product.name ASC, product.id ASC LIMIT 30', false, [capQ]],
};
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
(async () => {
  const c = await mysql.createConnection({ host: '127.0.0.1', port: 3307, user: 'root', password: 'root', database: 'gumato' });
  const out = {};
  for (const [name, [sql, optional, params = []]] of Object.entries(queries)) {
    try {
      const times = []; let rows;
      for (let i = 0; i < WARM + RUNS; i++) {
        const t = process.hrtime.bigint();
        [rows] = await c.query(sql, params);
        const ms = Number(process.hrtime.bigint() - t) / 1e6;
        if (i >= WARM) times.push(ms);
      }
      out[name] = { medianMs: +median(times).toFixed(2), p95Ms: +p95(times).toFixed(2), rows: rows.length };
    } catch (e) { if (!optional) throw e; out[name] = { skipped: e.code }; }
  }
  // 의미 검색: 현재 구현(VIEW 전체 + 임베딩 전체 조회 → JSON 파싱 → 내적 → 정렬)
  const q = Array.from({ length: 384 }, () => Math.random());
  const t2 = [];
  let bytes = 0;
  for (let i = 0; i < WARM + RUNS; i++) {
    const t = process.hrtime.bigint();
    const [[p], [e]] = await Promise.all([c.query('SELECT * FROM product_chat_view'), c.query('SELECT * FROM chat_product_embeddings')]);
    const m = new Map(e.map((r) => [r.productId, typeof r.embedding === 'string' ? JSON.parse(r.embedding) : r.embedding]));
    p.filter((x) => m.has(x.id)).map((x) => ({ x, s: m.get(x.id).reduce((acc, v, k) => acc + v * q[k], 0) })).sort((a, b) => b.s - a.s);
    if (i >= WARM) t2.push(Number(process.hrtime.bigint() - t) / 1e6);
    bytes = e.reduce((a, r) => a + JSON.stringify(r.embedding).length, 0);
  }
  out['chat.semantic.fullLoad'] = { medianMs: +median(t2).toFixed(2), p95Ms: +p95(t2).toFixed(2), embeddingMB: +(bytes / 1e6).toFixed(1) };
  out._meta = { capQLen: capQ.length, shortQLen: shortQ.length, longQLen: longQ.length, maxQLen: maxQ.length };
  fs.writeFileSync(`${__dirname}/results-${label}.json`, JSON.stringify(out, null, 2));
  console.table(Object.fromEntries(Object.entries(out).filter(([k]) => k !== '_meta')));
  console.log(out._meta);
  await c.end();
})();
