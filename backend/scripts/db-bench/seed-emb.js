const mysql = require('mysql2/promise');
(async () => {
  const c = await mysql.createConnection({ host: '127.0.0.1', port: 3307, user: 'root', password: 'root', database: 'gumato' });
  const [rows] = await c.query('SELECT id FROM product_chat_view');
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500).map((r) => {
      const v = Array.from({ length: 384 }, () => Math.random() * 2 - 1);
      const norm = Math.hypot(...v);
      return [r.id, JSON.stringify(v.map((x) => x / norm)), new Date()];
    });
    await c.query('INSERT INTO chat_product_embeddings (productId, embedding, updatedAt) VALUES ?', [batch]);
  }
  const [[n]] = await c.query('SELECT COUNT(*) n, AVG(LENGTH(embedding)) avgBytes FROM chat_product_embeddings');
  console.log(n);
  await c.end();
})();
