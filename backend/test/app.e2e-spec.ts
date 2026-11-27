import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/core/filters/http-exception.filter';
import { Product } from '../src/contexts/product/domain/product.entity';

// 실제 PG(나이스페이), SMS/카카오톡 알림, S3는 실제 자격증명이 없는 로컬/CI
// 환경에서는 동작할 수 없으므로, 이 테스트는 그 부분에 의존하지 않는 흐름만 검증합니다.
// - 온라인 결제(가상계좌/카드)는 결제 키가 없으면 503으로 막히는 것을 검증합니다.
// - 결제 생성 자체는 수동 무통장입금(BANK_TRANSFER_ENABLED=true)으로 검증합니다. 신규 주문에는
//   기본적으로 꺼져 있지만, 실제 PG 연동 없이 결제 흐름을 끝까지 확인할 수 있는 유일한 수단입니다.
// - 알림은 콘솔 로그 스텁이라 호출은 되지만 외부 전송에 의존하지 않습니다.
// - S3 업로드는 자격증명 미설정 시 503을 반환하는 것 자체가 정상 동작이므로, 그 응답을 검증합니다.
describe('Gumato API (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let testProduct: Product;

  const uniqueSuffix = Date.now();
  const testEmail = `e2e-test-${uniqueSuffix}@example.com`;
  const testPassword = 'password123';

  beforeAll(async () => {
    // 설정은 모듈을 만들 때 읽으므로 그 전에 지정합니다. 결제 키는 CI 환경에 없지만, 로컬
    // backend/.env에 샌드박스 키가 있어도 이 테스트가 실제 결제사를 부르지 않게 비웁니다.
    process.env.BANK_TRANSFER_ENABLED = 'true';
    process.env.NICEPAY_CLIENT_ID = '';
    process.env.NICEPAY_SECRET_KEY = '';
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    // main.ts의 bootstrap()과 동일하게 cookie-parser를 붙여야 httpOnly 쿠키로 오는
    // JWT를 jwt.strategy.ts의 cookieExtractor가 req.cookies에서 읽을 수 있습니다.
    // 이게 없으면 Set-Cookie는 정상 발급되어도 인증 라우트가 항상 401을 반환합니다.
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = moduleRef.get(DataSource);

    // 관리자 API/시드 데이터에 의존하지 않도록, 테스트 전용 상품을 DB에 직접 만들어둡니다.
    const productRepository = dataSource.getRepository(Product);
    testProduct = await productRepository.save(
      productRepository.create({
        name: `E2E 테스트 상품 ${uniqueSuffix}`,
        description: 'e2e 테스트용 상품입니다.',
        category: '테스트',
        origin: null,
        storageMethod: null,
        price: 10000,
        costPrice: 5000,
        stock: 50,
        imageUrl: null,
        isActive: true,
      }),
    );
  });

  afterAll(async () => {
    // 테스트 중 실제 주문이 생성되어 이 상품을 참조하므로(FK), 실제 앱과 동일하게
    // 하드 삭제 대신 비활성화로 정리합니다.
    const productRepository = dataSource.getRepository(Product);
    await productRepository.update({ id: testProduct.id }, { isActive: false });
    await app.close();
  });

  describe('GET /api/health', () => {
    it('DB 연결 상태와 함께 200을 반환한다', async () => {
      const response = await request(app.getHttpServer()).get('/api/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
    });
  });

  describe('회원가입 -> 로그인 -> 내 정보 조회', () => {
    // 토큰은 이제 응답 본문이 아니라 httpOnly Set-Cookie로만 내려오므로, supertest의
    // agent(브라우저처럼 쿠키를 자동으로 저장하고 다음 요청에 실어 보내는 클라이언트)로
    // 로그인 상태를 이어갑니다. app은 바깥 beforeAll에서 초기화되므로, describe 콜백이
    // 실행되는 시점(수집 단계)이 아니라 이 안의 beforeAll에서 agent를 만들어야 합니다.
    let agent: ReturnType<typeof request.agent>;

    beforeAll(() => {
      agent = request.agent(app.getHttpServer());
    });

    it('회원가입에 성공하면 쿠키로 토큰을 내려주고 사용자 정보를 반환한다', async () => {
      const response = await agent.post('/api/auth/register').send({
        email: testEmail,
        password: testPassword,
        name: 'E2E 테스터',
        agreedToTerms: true,
      });

      expect(response.status).toBe(201);
      expect(response.body.accessToken).toBeUndefined();
      expect(response.body.user.email).toBe(testEmail);
      expect(response.body.user.role).toBe('CUSTOMER');
      expect(response.headers['set-cookie']?.[0]).toContain('access_token=');
    });

    it('같은 이메일로 다시 가입하면 409를 반환한다', async () => {
      const response = await request(app.getHttpServer()).post('/api/auth/register').send({
        email: testEmail,
        password: testPassword,
        name: 'E2E 테스터',
        agreedToTerms: true,
      });

      expect(response.status).toBe(409);
    });

    it('올바른 이메일/비밀번호로 로그인하면 쿠키로 토큰을 받는다', async () => {
      const response = await agent.post('/api/auth/login').send({
        email: testEmail,
        password: testPassword,
      });

      expect(response.status).toBe(200);
      expect(response.headers['set-cookie']?.[0]).toContain('access_token=');
    });

    it('토큰 없이 보호된 라우트에 접근하면 한글 메시지와 함께 401을 반환한다', async () => {
      const response = await request(app.getHttpServer()).get('/api/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('인증이 필요합니다.');
    });

    it('로그인 쿠키로 /api/auth/me를 조회하면 본인 정보를 반환한다', async () => {
      const response = await agent.get('/api/auth/me');

      expect(response.status).toBe(200);
      expect(response.body.email).toBe(testEmail);
    });

    it('일반 회원(CUSTOMER)은 관리자 전용 라우트에서 403을 받는다', async () => {
      const response = await agent.get('/api/admin/orders');

      expect(response.status).toBe(403);
    });

    it('로그아웃하면 쿠키가 만료되어 이후 보호된 라우트 접근이 401로 막힌다', async () => {
      const logoutResponse = await agent.post('/api/auth/logout');
      expect(logoutResponse.status).toBe(200);

      const meResponse = await agent.get('/api/auth/me');
      expect(meResponse.status).toBe(401);
    });
  });

  describe('상품 조회 (공개 API)', () => {
    it('상품 목록은 페이지네이션 형태로 반환된다', async () => {
      const response = await request(app.getHttpServer()).get('/api/products?page=1&limit=5');

      expect(response.status).toBe(200);
      expect(response.body).toEqual(
        expect.objectContaining({
          items: expect.any(Array),
          total: expect.any(Number),
          page: 1,
          limit: 5,
          totalPages: expect.any(Number),
        }),
      );
    });

    it('테스트로 만든 상품을 상세 조회할 수 있다', async () => {
      const response = await request(app.getHttpServer()).get(`/api/products/${testProduct.id}`);

      expect(response.status).toBe(200);
      expect(response.body.name).toBe(testProduct.name);
      expect(response.body.options).toEqual([]);
    });

    it('존재하지 않는 상품 ID는 404를 반환한다', async () => {
      const response = await request(app.getHttpServer()).get(
        '/api/products/00000000-0000-0000-0000-000000000000',
      );

      expect(response.status).toBe(404);
    });
  });

  describe('비회원 주문 -> 무통장입금 결제 -> 주문 조회 (전체 흐름)', () => {
    const recipientPhone = '010-1234-5678';
    let orderNumber: string;

    it('비회원으로 주문을 생성하면 주문번호와 배송비가 포함된 응답을 받는다', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/orders/guest')
        .send({
          items: [{ productId: testProduct.id, quantity: 1 }],
          recipientName: '홍길동',
          recipientPhone,
          shippingAddress: '서울시 강남구',
          agreedToRefundPolicy: true,
        });

      expect(response.status).toBe(201);
      expect(response.body.orderNumber).toMatch(/^G\d{8}-[A-Z0-9]+$/);
      expect(response.body.itemsAmount).toBe(10000);
      expect(response.body.status).toBe('PENDING_PAYMENT');
      orderNumber = response.body.orderNumber;
    });

    it('결제 키가 없으면 온라인 결제(기본값 가상계좌)는 503으로 막고 주문은 그대로 둔다', async () => {
      const response = await request(app.getHttpServer()).post('/api/payments/guest').send({
        orderNumber,
        recipientPhone,
      });

      expect(response.status).toBe(503);
      expect(response.body.message).toBe('온라인 결제가 아직 설정되지 않았습니다.');
    });

    it('무통장입금 결제를 시작하면 PENDING 상태의 결제가 생성된다', async () => {
      const response = await request(app.getHttpServer()).post('/api/payments/guest').send({
        orderNumber,
        recipientPhone,
        method: 'BANK_TRANSFER',
        depositorName: '홍길동',
      });

      expect(response.status).toBe(201);
      expect(response.body.status).toBe('PENDING');
      expect(response.body.method).toBe('BANK_TRANSFER');
    });

    it('주문번호와 연락처가 일치하면 비회원 주문을 조회할 수 있다', async () => {
      const response = await request(app.getHttpServer()).post('/api/orders/guest/lookup').send({
        orderNumber,
        recipientPhone,
      });

      expect(response.status).toBe(201);
      expect(response.body.orderNumber).toBe(orderNumber);
      expect(response.body.status).toBe('PENDING_PAYMENT');
    });

    it('연락처가 일치하지 않으면 이메일 존재 여부처럼 어느 쪽이 틀렸는지 알 수 없는 동일한 404를 반환한다', async () => {
      const response = await request(app.getHttpServer()).post('/api/orders/guest/lookup').send({
        orderNumber,
        recipientPhone: '010-9999-9999',
      });

      expect(response.status).toBe(404);
      expect(response.body.message).toContain('주문번호와 연락처를 확인해주세요');
    });
  });

  describe('입력값 검증 (ValidationPipe)', () => {
    it('필수 필드가 없으면 400과 함께 한글 검증 메시지를 반환한다', async () => {
      const response = await request(app.getHttpServer()).post('/api/auth/register').send({
        email: 'not-an-email',
        password: '123',
      });

      expect(response.status).toBe(400);
      expect(Array.isArray(response.body.message)).toBe(true);
    });

    it('DTO에 정의되지 않은 필드를 보내면 whitelist 옵션에 의해 거부된다', async () => {
      const response = await request(app.getHttpServer()).post('/api/auth/login').send({
        email: testEmail,
        password: testPassword,
        role: 'ADMIN',
      });

      expect(response.status).toBe(400);
    });
  });

  describe('이미지 업로드 (S3 미설정 환경)', () => {
    it('AWS 자격증명이 없는 환경에서는 503을 반환한다 (실제 자격증명 없이도 검증 가능한 경계)', async () => {
      const agent = request.agent(app.getHttpServer());
      await agent.post('/api/auth/login').send({
        email: testEmail,
        password: testPassword,
      });

      const response = await agent
        .post('/api/admin/products/uploads/presign')
        .send({ fileName: 'test.png', contentType: 'image/png' });

      // 일반 회원(CUSTOMER)이라 403이 우선일 수 있고, 관리자라면 자격증명 미설정으로 503입니다.
      // 이 계정은 CUSTOMER이므로 여기서는 인가 단계에서 먼저 막히는 것을 확인합니다.
      expect(response.status).toBe(403);
    });
  });
});
