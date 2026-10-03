SET SESSION cte_max_recursion_depth = 1000000;
SET @cats = 20;
-- products 5,000 (90% active, 20 categories)
INSERT INTO products (id,name,description,category,origin,storageMethod,price,costPrice,stock,imageUrl,isActive,groupId,createdAt,updatedAt)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 5000)
SELECT UUID(), CONCAT(ELT(1+n%10,'제주','청송','나주','성주','영동','해남','고창','상주','이천','김해'), ELT(1+n%12,'감귤','사과','배','참외','포도','배추','수박','곶감','쌀','단감','애호박','양파'), ' ', n),
  CONCAT('신선한 국내산 ', ELT(1+n%12,'감귤','사과','배','참외','포도','배추','수박','곶감','쌀','단감','애호박','양파'), ' 상품입니다. 산지 직송으로 당일 수확해 보내드립니다. 상품번호 ', n),
  CONCAT('카테고리', n % @cats), '국내산', '냉장보관', 1000 + (n*37)%90000, 500 + (n*17)%40000, n%50, NULL,
  IF(n%10=0, 0, 1), NULL, NOW() - INTERVAL n MINUTE, NOW()
FROM seq;

INSERT INTO users (id,email,passwordHash,name,role,createdAt,updatedAt)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 20000)
SELECT UUID(), CONCAT('user',n,'@ex.com'), 'x', CONCAT('사용자',n), 'CUSTOMER', NOW() - INTERVAL n MINUTE, NOW() FROM seq;

CREATE TABLE tmp_p AS SELECT id, price, costPrice, ROW_NUMBER() OVER (ORDER BY id) rn FROM products;
CREATE TABLE tmp_u AS SELECT id, ROW_NUMBER() OVER (ORDER BY id) rn FROM users;
ALTER TABLE tmp_p ADD PRIMARY KEY (rn); ALTER TABLE tmp_u ADD PRIMARY KEY (rn);

-- orders 100,000 over ~1 year
INSERT INTO orders (id,user_id,orderNumber,status,itemsAmount,shippingFee,discountAmount,totalAmount,recipientName,recipientPhone,shippingAddress,paymentDueAt,createdAt,updatedAt)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 100000)
SELECT UUID(), (SELECT id FROM tmp_u WHERE rn = 1 + (seq.n*7919)%20000), CONCAT('ORD', LPAD(n,10,'0')),
  IF(n%10<8,'PAID','CANCELED'), 30000, 3000, 0, 33000, CONCAT('수령인',n), CONCAT('010-', LPAD(n%10000,4,'0'), '-', LPAD(n%9999,4,'0')), '서울시',
  NOW(), NOW() - INTERVAL (n*5) MINUTE, NOW()
FROM seq;

CREATE TABLE tmp_o AS SELECT id, createdAt, status, ROW_NUMBER() OVER (ORDER BY id) rn FROM orders;
ALTER TABLE tmp_o ADD PRIMARY KEY (rn);

-- order_items 250,000 (2.5 per order), skewed toward low product rn (popular)
INSERT INTO order_items (id,order_id,product_id,productName,unitPrice,unitCostPrice,quantity)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 250000)
SELECT UUID(), o.id, p.id, '상품', p.price, p.costPrice, 1 + n%3
FROM seq JOIN tmp_o o ON o.rn = 1 + (seq.n % 100000)
JOIN tmp_p p ON p.rn = 1 + FLOOR(POW((seq.n*2654435761 % 1000003)/1000003, 2) * 5000) % 5000;

-- payments 1 per order
INSERT INTO payments (id,order_id,method,status,amount,depositorName,confirmedAt,refundedAt,createdAt,updatedAt)
SELECT UUID(), o.id, 'BANK_TRANSFER', IF(o.status='PAID', IF(o.rn%25=0,'REFUNDED','CONFIRMED'), 'PENDING'), 33000, CONCAT('입금자',o.rn),
  IF(o.status='PAID', o.createdAt + INTERVAL 1 HOUR, NULL), IF(o.status='PAID' AND o.rn%25=0, o.createdAt + INTERVAL 2 DAY, NULL), o.createdAt, NOW()
FROM tmp_o o;

INSERT INTO admin_audit_logs (id,action,actorEmail,targetId,detail,createdAt)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 200000)
SELECT UUID(), 'product.update', 'admin@ex.com', UUID(), JSON_OBJECT('stock', n), NOW() - INTERVAL n MINUTE FROM seq;

CREATE OR REPLACE VIEW product_chat_view AS
  SELECT id, name, description, category, origin, storageMethod, price, imageUrl FROM products WHERE isActive = true;

DROP TABLE tmp_p, tmp_u, tmp_o;
ANALYZE TABLE products, orders, order_items, payments, users, admin_audit_logs;
