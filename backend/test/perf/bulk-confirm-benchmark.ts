/**
 * 무통장입금 확인 성능 벤치마크: 기존(건별) 확인 vs 신규(일괄) 확인.
 *
 * 실제 개발 DB(gumato)를 건드리지 않도록, 별도 스키마(gumato_benchmark)를 만들어
 * 그 안에서만 주문/결제/유저를 생성하고 측정한 뒤 스키마 자체를 통째로 삭제합니다.
 * (docker-compose의 MYSQL_USER는 MYSQL_DATABASE=gumato 하나에만 권한이 있으므로,
 * 새 스키마 생성/삭제와 그 스키마에 대한 권한 부여는 root 계정으로 수행합니다.)
 *
 * 실행: cd backend && npx ts-node -r tsconfig-paths/register test/perf/bulk-confirm-benchmark.ts
 * 사전 조건: docker compose up -d mysql redis (로컬 3306/6379)
 *
 * SIMULATED_LATENCY_MS=75 (기본값, 실제 운영 서버 curl 실측 기반)처럼 편도 네트워크
 * 지연(ms)을 지정하면, 백엔드 앞에 지연 주입 프록시를 세워 매 API 호출마다 그만큼의
 * 왕복 지연이 낀 것처럼 측정합니다. 0으로 주면 지연 없이(순수 loopback) 측정합니다.
 */
import 'reflect-metadata';
import http from 'http';
import mysql from 'mysql2/promise';

const DB_HOST = process.env.DB_HOST ?? 'localhost';
const DB_PORT = Number(process.env.DB_PORT ?? 3306);
const DB_USER = process.env.DB_USER ?? 'gumato';
const DB_ROOT_PASSWORD = process.env.MYSQL_ROOT_PASSWORD ?? 'root';
const BENCHMARK_DB_NAME = 'gumato_benchmark';

const BATCH_SIZES = [20, 50];

// 관리자 브라우저 <-> 서버 사이의 실제 네트워크 왕복 지연을 흉내내기 위한 값(편도, ms).
// 기본 75ms는 임의로 가정한 값이 아니라, 실제 운영 서버(https://gumato.kro.kr)에 curl로
// 직접 요청을 보내 측정한 왕복 지연(연결 재사용 시 TTFB 기준 약 150ms)의 절반입니다.
// 0으로 주면 지연 프록시 없이(순수 loopback) 측정합니다.
const SIMULATED_LATENCY_MS = Number(process.env.SIMULATED_LATENCY_MS ?? 75);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// HTTP 레벨 지연 주입 프록시. 백엔드 앞단에 세워두고, 요청을 백엔드로 전달하기 전/후에
// latencyMs만큼 대기시켜 "요청마다" 왕복 지연이 붙는 실제 네트워크 환경을 재현합니다.
// (TCP 소켓 하나를 여러 요청이 재사용하더라도, 지연을 요청 핸들러 안에서 걸기 때문에
// 매 HTTP 요청마다 동일하게 적용됩니다.)
async function createLatencyProxy(targetPort: number, latencyMs: number): Promise<http.Server> {
  const proxy = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      void (async () => {
        await sleep(latencyMs);
        const body = Buffer.concat(chunks);
        const headers = { ...req.headers };
        delete headers['content-length'];
        delete headers.host;
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: targetPort,
            path: req.url,
            method: req.method,
            headers,
          },
          (proxyRes) => {
            const resChunks: Buffer[] = [];
            proxyRes.on('data', (chunk: Buffer) => resChunks.push(chunk));
            proxyRes.on('end', () => {
              void (async () => {
                await sleep(latencyMs);
                res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
                res.end(Buffer.concat(resChunks));
              })();
            });
          },
        );
        proxyReq.on('error', (err) => {
          res.writeHead(502);
          res.end(String(err));
        });
        proxyReq.end(body.length > 0 ? body : undefined);
      })();
    });
  });
  await new Promise<void>((resolve) => proxy.listen(0, resolve));
  return proxy;
}

interface BenchmarkResult {
  count: number;
  individualMs: number;
  individualCalls: number;
  bulkMs: number;
  bulkCalls: number;
}

async function setupBenchmarkDatabase(): Promise<void> {
  const rootConnection = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: 'root',
    password: DB_ROOT_PASSWORD,
  });
  try {
    await rootConnection.query(`DROP DATABASE IF EXISTS \`${BENCHMARK_DB_NAME}\``);
    await rootConnection.query(`CREATE DATABASE \`${BENCHMARK_DB_NAME}\``);
    await rootConnection.query(
      `GRANT ALL PRIVILEGES ON \`${BENCHMARK_DB_NAME}\`.* TO '${DB_USER}'@'%'`,
    );
    await rootConnection.query('FLUSH PRIVILEGES');
  } finally {
    await rootConnection.end();
  }
}

async function teardownBenchmarkDatabase(): Promise<void> {
  const rootConnection = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: 'root',
    password: DB_ROOT_PASSWORD,
  });
  try {
    await rootConnection.query(`DROP DATABASE IF EXISTS \`${BENCHMARK_DB_NAME}\``);
  } finally {
    await rootConnection.end();
  }
}

async function main(): Promise<void> {
  await setupBenchmarkDatabase();
  // ConfigModule이 process.env를 읽는 시점(NestFactory.create 호출 이후) 이전에
  // DB_NAME을 오버라이드해야 앱 전체가 새 스키마를 바라봅니다.
  process.env.DB_NAME = BENCHMARK_DB_NAME;

  // src 하위 모듈은 process.env.DB_NAME이 세팅된 뒤에 import되어야 하므로 동적 import 사용.
  const { NestFactory } = await import('@nestjs/core');
  const { ValidationPipe } = await import('@nestjs/common');
  const { DataSource } = await import('typeorm');
  const cookieParser = (await import('cookie-parser')).default;
  const request = (await import('supertest')).default;
  const { AppModule } = await import('../../src/app.module');
  const { RedisResilientThrottlerGuard } =
    await import('../../src/core/guards/redis-resilient-throttler.guard');

  // 벤치마크는 짧은 시간에 확인 API를 반복 호출해 순수 처리 시간을 재는 것이 목적이라,
  // 전역 rate limit(분당 60회) 가드는 측정을 방해할 뿐입니다. DI 컨테이너를 거치지 않고
  // 가드 클래스의 canActivate를 직접 통과 처리로 패치합니다(APP_GUARD 프로바이더 오버라이드는
  // 전역 가드가 컴파일 시점에 이미 고정되어 반영되지 않았습니다).
  (
    RedisResilientThrottlerGuard.prototype as unknown as { canActivate: () => Promise<boolean> }
  ).canActivate = async () => true;

  const { Product } = await import('../../src/contexts/product/domain/product.entity');
  const { Order } = await import('../../src/contexts/order/domain/order.entity');
  const { OrderItem } = await import('../../src/contexts/order/domain/order-item.entity');
  const { OrderStatus } = await import('../../src/contexts/order/domain/order-status.enum');
  const { Payment } = await import('../../src/contexts/payment/domain/payment.entity');
  const { PaymentMethod } = await import('../../src/contexts/payment/domain/payment-method.enum');
  const { PaymentStatus } = await import('../../src/contexts/payment/domain/payment-status.enum');
  const { User } = await import('../../src/contexts/user/domain/user.entity');
  const { UserRole } = await import('../../src/contexts/user/domain/user-role.enum');

  const app = await NestFactory.create(AppModule, { logger: false });
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  await app.init();
  await app.listen(0);

  const dataSource = app.get(DataSource);
  const backendAddress = (app.getHttpServer() as http.Server).address();
  const backendPort =
    backendAddress && typeof backendAddress === 'object' ? backendAddress.port : 0;

  const latencyProxy =
    SIMULATED_LATENCY_MS > 0 ? await createLatencyProxy(backendPort, SIMULATED_LATENCY_MS) : null;
  const server = latencyProxy ?? app.getHttpServer();

  if (latencyProxy) {
    console.log(
      `요청당 편도 ${SIMULATED_LATENCY_MS}ms(왕복 약 ${SIMULATED_LATENCY_MS * 2}ms) 네트워크 지연을 시뮬레이션합니다.`,
    );
  } else {
    console.log('네트워크 지연 시뮬레이션 없이(순수 loopback) 측정합니다.');
  }

  try {
    // 벤치마크 전용 상품 하나를 만들어 모든 주문이 재사용합니다.
    const productRepository = dataSource.getRepository(Product);
    const product = await productRepository.save(
      productRepository.create({
        name: '벤치마크 테스트 상품',
        description: '성능 측정용',
        category: '테스트',
        origin: null,
        storageMethod: null,
        price: 10000,
        costPrice: 5000,
        stock: 100000,
        imageUrl: null,
        isActive: true,
      }),
    );

    // 관리자 계정: 회원가입 API로 만든 뒤 role만 DB에서 직접 ADMIN으로 승격합니다.
    // (JwtStrategy가 매 요청마다 DB에서 role을 재조회하므로 재로그인 없이 즉시 반영됩니다.)
    const adminEmail = `bench-admin-${Date.now()}@example.com`;
    const adminPassword = 'password123!';
    const registerResponse = await request(server).post('/api/auth/register').send({
      email: adminEmail,
      password: adminPassword,
      name: '벤치마크 관리자',
      agreedToTerms: true,
    });
    if (registerResponse.status !== 201) {
      throw new Error(
        `관리자 가입 실패: ${registerResponse.status} ${JSON.stringify(registerResponse.body)}`,
      );
    }
    const userRepository = dataSource.getRepository(User);
    await userRepository.update({ email: adminEmail }, { role: UserRole.ADMIN });

    const agent = request.agent(server);
    const loginResponse = await agent
      .post('/api/auth/login')
      .send({ email: adminEmail, password: adminPassword });
    if (loginResponse.status !== 200) {
      throw new Error(`관리자 로그인 실패: ${loginResponse.status}`);
    }

    const orderRepository = dataSource.getRepository(Order);
    const orderItemRepository = dataSource.getRepository(OrderItem);
    const paymentRepository = dataSource.getRepository(Payment);

    // 확인 대기(PENDING) 상태의 무통장입금 주문 count건을 DB에 직접 시드합니다.
    // (HTTP로 매번 주문 생성부터 하면 측정 대상이 아닌 시드 과정이 결과를 왜곡합니다.)
    async function seedPendingPayments(count: number, label: string): Promise<string[]> {
      const paymentIds: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const order = await orderRepository.save(
          orderRepository.create({
            user: null,
            orderNumber: `BENCH-${label}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
            status: OrderStatus.PENDING_PAYMENT,
            itemsAmount: 10000,
            shippingFee: 0,
            couponCode: null,
            discountAmount: 0,
            totalAmount: 10000,
            recipientName: '벤치마크 수령인',
            recipientPhone: '010-0000-0000',
            recipientEmail: null,
            shippingAddress: '서울시 강남구',
            agreedToRefundPolicy: true,
            paymentDueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          }),
        );
        await orderItemRepository.save(
          orderItemRepository.create({
            order,
            product,
            productOption: null,
            productName: product.name,
            optionName: null,
            unitPrice: 10000,
            unitCostPrice: 5000,
            quantity: 1,
          }),
        );
        const payment = await paymentRepository.save(
          paymentRepository.create({
            order,
            method: PaymentMethod.BANK_TRANSFER,
            status: PaymentStatus.PENDING,
            amount: 10000,
            depositorName: '벤치마크 입금자',
            confirmedAt: null,
          }),
        );
        paymentIds.push(payment.id);
      }
      return paymentIds;
    }

    const results: BenchmarkResult[] = [];

    for (const count of BATCH_SIZES) {
      console.log(`\n=== ${count}건 측정 시작 ===`);

      // 1) 기존 방식: 건별 개별 확인 (PATCH /api/admin/payments/:id/confirm 을 count번 호출)
      const individualIds = await seedPendingPayments(count, `individual-${count}`);
      const individualStart = performance.now();
      for (const paymentId of individualIds) {
        const response = await agent.patch(`/api/admin/payments/${paymentId}/confirm`);
        if (response.status !== 200) {
          throw new Error(
            `개별 확인 실패 (paymentId=${paymentId}): ${response.status} ${JSON.stringify(response.body)}`,
          );
        }
      }
      const individualMs = performance.now() - individualStart;
      console.log(
        `[기존 방식] ${count}건 개별 확인 완료 — API 호출 ${individualIds.length}회, ${individualMs.toFixed(1)}ms`,
      );

      // 2) 신규 방식: 체크박스 일괄 확인 (PATCH /api/admin/payments/bulk-confirm 을 1번 호출)
      const bulkIds = await seedPendingPayments(count, `bulk-${count}`);
      const bulkStart = performance.now();
      const bulkResponse = await agent
        .patch('/api/admin/payments/bulk-confirm')
        .send({ paymentIds: bulkIds });
      const bulkMs = performance.now() - bulkStart;
      if (bulkResponse.status !== 200) {
        throw new Error(
          `일괄 확인 실패: ${bulkResponse.status} ${JSON.stringify(bulkResponse.body)}`,
        );
      }
      if (bulkResponse.body.confirmed?.length !== bulkIds.length) {
        throw new Error(
          `일괄 확인 결과 불일치: confirmed=${bulkResponse.body.confirmed?.length}, 기대값=${bulkIds.length}`,
        );
      }
      console.log(`[일괄 방식] ${count}건 일괄 확인 완료 — API 호출 1회, ${bulkMs.toFixed(1)}ms`);

      results.push({
        count,
        individualMs,
        individualCalls: individualIds.length,
        bulkMs,
        bulkCalls: 1,
      });
    }

    console.log('\n=== 결과 요약 ===');
    console.log(
      '| 처리 건수 | 기존 방식(개별) API 호출 | 기존 방식 소요시간 | 일괄 방식 API 호출 | 일괄 방식 소요시간 | 단축률 |',
    );
    console.log('|---|---|---|---|---|---|');
    for (const result of results) {
      const speedup = ((1 - result.bulkMs / result.individualMs) * 100).toFixed(1);
      console.log(
        `| ${result.count}건 | ${result.individualCalls}회 | ${result.individualMs.toFixed(1)}ms | ${result.bulkCalls}회 | ${result.bulkMs.toFixed(1)}ms | ${speedup}% |`,
      );
    }
  } finally {
    if (latencyProxy) {
      await new Promise<void>((resolve) => latencyProxy.close(() => resolve()));
    }
    await app.close();
  }
}

main()
  .then(() => teardownBenchmarkDatabase())
  .then(() => {
    console.log('\n벤치마크 스키마(gumato_benchmark) 정리 완료 — 실제 DB(gumato)는 영향 없음.');
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('벤치마크 실행 중 오류:', error);
    try {
      await teardownBenchmarkDatabase();
    } catch (cleanupError) {
      console.error('정리 중 추가 오류:', cleanupError);
    }
    process.exit(1);
  });
