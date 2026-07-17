export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000';
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? 'Gumato';

// 정확한 재고 수는 고객에게 노출하지 않으므로, 명백히 비정상적인 대량 담기를 막는
// 정도의 상한만 둡니다. 실제 재고 검증은 결제 시점에 서버에서 다시 이뤄집니다.
export const MAX_CART_QUANTITY = 99;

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
};
