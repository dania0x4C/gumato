export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000';
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? 'Gumato';

// 정확한 재고 수는 고객에게 노출하지 않으므로, 명백히 비정상적인 대량 담기를 막는
// 정도의 상한만 둡니다. 실제 재고 검증은 결제 시점에 서버에서 다시 이뤄집니다.
export const MAX_CART_QUANTITY = 99;

// 결제 전 미리보기용입니다. 실제 배송비/무료배송 여부는 항상 백엔드가 최종 계산합니다.
// 백엔드 SHIPPING_FEE / FREE_SHIPPING_THRESHOLD와 값을 맞춰주세요.
export const SHIPPING_FEE = Number(process.env.NEXT_PUBLIC_SHIPPING_FEE ?? 3000);
export const FREE_SHIPPING_THRESHOLD = Number(
  process.env.NEXT_PUBLIC_FREE_SHIPPING_THRESHOLD ?? 30000,
);

// sitemap.xml, robots.txt, Open Graph 절대 URL 생성에 사용됩니다. 배포 시 실제 도메인으로 설정해주세요.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(
  /\/$/,
  '',
);

// 서버 컴포넌트(컨테이너 내부)에서만 사용: 브라우저가 아닌 서버 간 통신이므로
// docker-compose 서비스명(API_BASE_URL)을 우선하고, 없으면 공개 URL로 대체합니다.
export const SERVER_API_BASE_URL = process.env.API_BASE_URL ?? API_BASE_URL;

// 전자상거래법상 표시 의무가 있는 사업자 정보입니다. 실제 값은 배포 전 환경변수로 채워주세요.
export const BUSINESS_INFO = {
  companyName: process.env.NEXT_PUBLIC_COMPANY_NAME ?? '(상호명 입력 필요)',
  representativeName: process.env.NEXT_PUBLIC_REPRESENTATIVE_NAME ?? '(대표자명 입력 필요)',
  businessRegistrationNumber:
    process.env.NEXT_PUBLIC_BUSINESS_REG_NO ?? '(사업자등록번호 입력 필요)',
  mailOrderRegistrationNumber:
    process.env.NEXT_PUBLIC_MAIL_ORDER_REG_NO ?? '(통신판매업신고번호 입력 필요)',
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? '(사업장 주소 입력 필요)',
  phone: process.env.NEXT_PUBLIC_COMPANY_PHONE ?? '(고객센터 전화번호 입력 필요)',
  email: process.env.NEXT_PUBLIC_COMPANY_EMAIL ?? '(고객센터 이메일 입력 필요)',
  // 전자상거래법상 필수 고지사항인 "재화의 공급방법 및 공급시기"에 해당합니다.
  deliveryLeadTime: process.env.NEXT_PUBLIC_DELIVERY_LEAD_TIME ?? '입금 확인 후 영업일 기준 (입력 필요)일 이내 발송',
};

// 전자상거래법 제24조(소비자피해보상보험계약 등의 체결): 선지급식 결제(무통장입금)를
// 받으면서 결제대금예치(에스크로)·소비자피해보상보험·채무지급보증계약 중 어느 것도
// 체결하지 않았다면, 그 사실을 소비자에게 결제 전에 고지해야 합니다. 실제로 위 서비스에
// 가입하게 되면 NEXT_PUBLIC_HAS_PURCHASE_PROTECTION=true로 바꾸고 안내 문구도 서비스명에
// 맞게 수정해주세요.
export const HAS_PURCHASE_PROTECTION = process.env.NEXT_PUBLIC_HAS_PURCHASE_PROTECTION === 'true';
