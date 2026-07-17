import { LegalDisclaimer } from '@/components/legal-disclaimer';
import { BUSINESS_INFO } from '@/lib/constants';
import { PurchaseProtectionNotice } from '@/components/purchase-protection-notice';

export default function TermsPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-xl font-bold">이용약관</h1>
      <LegalDisclaimer />
      <div className="flex flex-col gap-6 text-sm leading-relaxed text-gray-700">
        <section>
          <h2 className="mb-2 font-bold">제1조 (목적)</h2>
          <p>
            이 약관은 {BUSINESS_INFO.companyName}(이하 &quot;회사&quot;)이 운영하는 쇼핑몰에서
            제공하는 서비스의 이용조건 및 절차, 회사와 회원 간의 권리·의무 및 책임사항을
            규정함을 목적으로 합니다. (입력 필요: 실제 서비스 범위에 맞게 구체화)
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제2조 (회원가입 및 계약의 성립)</h2>
          <p>(입력 필요: 가입 절차, 이용계약 성립 시점, 회사의 승낙 거부 사유 등)</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제3조 (주문 및 결제)</h2>
          <p className="mb-2">(입력 필요: 주문 절차, 결제수단, 결제 확정 시점 — 무통장입금 확인 기준 등)</p>
          <PurchaseProtectionNotice />
        </section>
        <section>
          <h2 className="mb-2 font-bold">제4조 (청약철회 및 환불)</h2>
          <p>
            자세한 내용은{' '}
            <a href="/refund-policy" className="text-brand-700 underline">
              환불정책
            </a>
            을 따릅니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제5조 (회사의 의무 및 면책)</h2>
          <p>(입력 필요)</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제6조 (분쟁 해결)</h2>
          <p>(입력 필요: 관할 법원, 준거법 등)</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제7조 (미성년자의 회원가입)</h2>
          <p>
            만 14세 미만 아동은 법정대리인의 동의 없이 회원가입을 할 수 없습니다. 법정대리인은
            아동의 개인정보 조회·정정·삭제를 회사에 요청할 수 있습니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">사업자 정보</h2>
          <ul className="flex flex-col gap-1">
            <li>상호: {BUSINESS_INFO.companyName}</li>
            <li>대표자: {BUSINESS_INFO.representativeName}</li>
            <li>사업자등록번호: {BUSINESS_INFO.businessRegistrationNumber}</li>
            <li>통신판매업 신고번호: {BUSINESS_INFO.mailOrderRegistrationNumber}</li>
            <li>주소: {BUSINESS_INFO.address}</li>
            <li>연락처: {BUSINESS_INFO.phone}</li>
            <li>이메일: {BUSINESS_INFO.email}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
