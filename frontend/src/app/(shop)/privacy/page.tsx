import { LegalDisclaimer } from '@/components/legal-disclaimer';
import { BUSINESS_INFO } from '@/lib/constants';

export default function PrivacyPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-xl font-bold">개인정보처리방침</h1>
      <LegalDisclaimer />
      <div className="flex flex-col gap-6 text-sm leading-relaxed text-gray-700">
        <section>
          <h2 className="mb-2 font-bold">1. 수집하는 개인정보 항목</h2>
          <p>
            회원가입 시: 이메일, 비밀번호(암호화 저장), 이름
            <br />
            주문 시: 받는 분 이름, 연락처, 배송지 주소, 입금자명
            <br />
            (입력 필요: 실제 수집 항목과 일치하는지 확인)
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">2. 개인정보의 수집 및 이용 목적</h2>
          <p>회원 관리, 주문/배송 처리, 결제 확인, 고객 문의 대응 등 (입력 필요: 구체화)</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">3. 개인정보의 보유 및 이용 기간</h2>
          <p>
            (입력 필요: 전자상거래법 등 관계법령에 따른 보존 기간 — 예: 계약/청약철회 기록 5년,
            대금결제 및 재화 공급 기록 5년, 소비자 불만/분쟁처리 기록 3년 등)
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">4. 개인정보의 제3자 제공 및 위탁</h2>
          <p>(입력 필요: 배송을 위한 택배사 제공 여부, PG사 위탁 여부 등)</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">5. 이용자의 권리와 행사 방법</h2>
          <p>회원은 언제든지 자신의 개인정보를 조회, 수정, 삭제, 처리정지를 요청할 수 있습니다.</p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">6. 쿠키 및 유사 기술의 사용</h2>
          <p>
            로그인 상태 유지를 위해 접속 토큰을, 장바구니 보존을 위해 브라우저의 로컬 스토리지를
            사용합니다. 이는 브라우저 자체 저장 기능으로, 브라우저 설정에서 언제든지 삭제할 수
            있으며 삭제 시 로그인 상태와 장바구니 내용이 초기화될 수 있습니다. (입력 필요: 방문자
            통계·광고 등 추가로 쿠키를 사용하는 외부 서비스를 연동하면 해당 내용을 추가해주세요)
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">7. 만 14세 미만 아동의 개인정보 처리</h2>
          <p>
            회사는 만 14세 미만 아동의 개인정보를 수집하지 않는 것을 원칙으로 하며, 법정대리인의
            동의 없이 가입한 아동의 개인정보를 인지한 경우 지체 없이 삭제 조치합니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">8. 개인정보 보호책임자</h2>
          <ul className="flex flex-col gap-1">
            <li>담당자: {BUSINESS_INFO.representativeName}</li>
            <li>연락처: {BUSINESS_INFO.phone}</li>
            <li>이메일: {BUSINESS_INFO.email}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
