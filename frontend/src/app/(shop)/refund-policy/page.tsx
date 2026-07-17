import { LegalDisclaimer } from '@/components/legal-disclaimer';
import { BUSINESS_INFO } from '@/lib/constants';

export default function RefundPolicyPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-xl font-bold">환불정책</h1>
      <LegalDisclaimer />
      <div className="flex flex-col gap-6 text-sm leading-relaxed text-gray-700">
        <section>
          <h2 className="mb-2 font-bold">0. 배송 방법 및 소요기간</h2>
          <p>
            택배를 통해 배송되며, {BUSINESS_INFO.deliveryLeadTime}됩니다. 신선식품 특성상 기상
            여건이나 산지 사정에 따라 발송이 지연될 수 있으며, 지연 시 안내드립니다.
          </p>
        </section>
        <section className="rounded border border-gray-200 bg-gray-50 p-4">
          <h2 className="mb-2 font-bold">신선식품 청약철회 제한 안내 (입력/검토 필요)</h2>
          <p>
            전자상거래법상 소비자는 원칙적으로 구매 후 7일 이내 단순 변심에 의한 청약철회(환불)가
            가능하지만, 신선농산물처럼 <strong>시간이 지나면 재판매가 어려운 상품</strong>은 예외로
            인정될 수 있습니다. 다만 이 예외를 적용하려면{' '}
            <strong>구매 시점에 소비자에게 명확히 고지</strong>해야 법적으로 유효합니다.
            현재 이 사이트는 해당 고지를 결제 화면에 표시하도록 되어 있으나, 정확한 문구와 적용
            범위는 반드시 법률 검토를 받으시기 바랍니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">1. 취소 가능 시점</h2>
          <p>
            배송 준비(상품 포장) 시작 전까지는 사이트에서 직접 주문을 취소할 수 있습니다. 이미
            배송이 시작된 이후의 반품/교환/환불 문의는 고객센터로 연락해주세요. (입력 필요:
            고객센터 연락처)
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">2. 환불 처리 방법</h2>
          <p>
            무통장입금으로 결제하신 경우, 취소/환불이 확정되면 입금하신 계좌로 관리자가 직접
            환불 처리를 진행합니다. 환불은 영업일 기준 (입력 필요: 소요 기간)일 이내에
            처리됩니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">3. 상품 하자로 인한 반품/교환</h2>
          <p>
            수령하신 상품이 파손되었거나 표시된 상품과 다른 경우, 수령일로부터 (입력 필요: 기간)
            이내에 고객센터로 연락 주시면 확인 후 반품/교환/환불을 도와드립니다. 이 경우 배송비는
            판매자가 부담합니다.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-bold">4. 환불 불가 사유</h2>
          <p>(입력 필요: 예 — 신선식품 특성상 이미 소비/사용한 경우, 고객 과실로 훼손된 경우 등)</p>
        </section>
      </div>
    </div>
  );
}
