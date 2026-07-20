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
            이 약관은 {BUSINESS_INFO.companyName}(이하 &quot;회사&quot;)이 운영하는 온라인 쇼핑몰
            (이하 &quot;몰&quot;)에서 제공하는 신선 농산물 판매 서비스(이하 &quot;서비스&quot;)의
            이용조건 및 절차, 회사와 회원 간의 권리·의무 및 책임사항을 규정함을 목적으로 합니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제2조 (회원가입 및 계약의 성립)</h2>
          <p>
            이용자는 몰이 정한 가입 양식에 따라 회원정보를 기입한 후 이 약관에 동의한다는 의사표시를
            함으로써 회원가입을 신청하며, 회사는 신청에 대하여 승낙함을 원칙으로 합니다. 회원가입계약의
            성립 시기는 회사의 승낙이 회원에게 도달한 시점으로 합니다. 다만 회사는 신청 내용에 허위,
            기재누락, 오기가 있는 경우, 부정한 용도로 서비스를 이용하려는 경우, 타인의 명의를
            이용한 경우, 기타 회사가 정한 이용신청 요건을 충족하지 못한 경우에는 승낙을 유보하거나
            거부할 수 있습니다. 만 14세 미만 아동의 회원가입에 관해서는 제7조를 따릅니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제3조 (주문 및 결제)</h2>
          <p className="mb-2">
            이용자는 몰이 정한 절차에 따라 상품을 장바구니에 담고 배송정보(받는 분 이름·연락처·배송지
            주소)를 입력하여 주문합니다. 결제수단은 무통장입금과 신용/체크카드(토스페이먼츠 결제위젯)를
            지원합니다. 무통장입금의 경우 회사가 입금 사실을 확인한 시점에, 카드 결제의 경우 결제
            승인이 완료된 시점에 결제가 확정되며 상품 준비 절차가 시작됩니다. 무통장입금 주문이 소정의
            입금기한 내에 입금 확인되지 않으면 주문이 취소될 수 있습니다.
          </p>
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
          <p>
            회사는 관련 법령과 이 약관이 정하는 바에 따라 지속적이고 안정적으로 서비스를 제공하기
            위해 노력하며, 이용자의 개인정보를 보호하기 위한 보안 시스템을 갖춥니다. 회사는 천재지변,
            불가항력적 사유, 이용자의 귀책사유로 인한 서비스 이용 장애에 대해서는 책임을 지지
            않습니다. 산지 사정이나 기상 여건 등 회사의 통제 범위를 벗어난 사유로 배송이 지연되는
            경우, 회사는 이를 이용자에게 안내하며 고의 또는 중대한 과실이 없는 한 이에 대한 책임을
            지지 않습니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">제6조 (분쟁 해결)</h2>
          <p>
            몰과 이용자 간에 발생한 전자상거래 분쟁에 관한 소송은 제소 당시 이용자의 주소를, 주소가
            없는 경우 거소를 관할하는 지방법원의 전속관할로 합니다. 다만 제소 당시 이용자의 주소 또는
            거소가 분명하지 않거나 외국 거주자의 경우에는 민사소송법상의 관할법원에 제기합니다. 몰과
            이용자 간에 제기된 전자상거래 소송에는 대한민국 법을 적용합니다.
          </p>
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
