import { Metadata } from 'next';
import Link from 'next/link';
import { getShippingSettings } from '@/lib/settings';
import { ChevronDownIcon } from '@/components/icons';

export const metadata: Metadata = {
  title: '자주 묻는 질문',
  description: '배송, 결제, 취소/환불, 회원 서비스에 대해 자주 묻는 질문을 모았습니다.',
};

interface FaqItem {
  question: string;
  answer: JSX.Element;
}

interface FaqCategory {
  title: string;
  items: FaqItem[];
}

const buildFaqCategories = (shippingFee: number, freeShippingThreshold: number): FaqCategory[] => [
  {
    title: '배송/주문',
    items: [
      {
        question: '배송비는 얼마인가요?',
        answer: (
          <p>
            상품 금액 합계가 {freeShippingThreshold.toLocaleString()}원 이상이면 무료배송이고,
            미만이면 배송비 {shippingFee.toLocaleString()}원이 부과됩니다. 신선식품 특성상 기상
            여건이나 산지 사정에 따라 발송이 지연될 수 있습니다.
          </p>
        ),
      },
      {
        question: '주문 후 취소할 수 있나요?',
        answer: (
          <p>
            배송 준비(포장) 시작 전까지는 마이페이지 또는 비회원 주문조회에서 직접 주문을 취소할
            수 있습니다. 이미 배송이 시작된 이후에는 취소 버튼이 사라지며, 반품/교환 문의로
            진행됩니다.
          </p>
        ),
      },
      {
        question: '비회원으로 주문했는데 배송 상태를 어떻게 확인하나요?',
        answer: (
          <p>
            주문 시 안내되는 주문번호와 주문 시 입력한 연락처로{' '}
            <Link href="/guest-order-lookup" className="link">
              비회원 주문조회
            </Link>{' '}
            페이지에서 확인할 수 있습니다.
          </p>
        ),
      },
      {
        question: '품절된 상품은 언제 다시 살 수 있나요?',
        answer: (
          <p>
            품절 상품 페이지에서 이메일을 입력해 재입고 알림을 신청할 수 있습니다.
            신청 후 받으신 확인 메일의 링크를 눌러야 신청이 최종 완료됩니다(다른 사람의
            이메일로 오신청되는 것을 막기 위한 절차입니다). 찜한 상품이 품절되면 별도 신청 없이도
            자동으로 재입고 알림이 등록됩니다.
          </p>
        ),
      },
    ],
  },
  {
    title: '결제',
    items: [
      {
        question: '어떤 결제 수단을 지원하나요?',
        answer: <p>무통장입금(계좌이체)과 신용/체크카드 결제를 지원합니다.</p>,
      },
      {
        question: '무통장입금은 언제까지 해야 하나요?',
        answer: (
          <p>
            주문 후 24시간 이내에 입금해야 하며, 이 시간이 지나면 주문이 자동으로 취소됩니다.
            입금자명이 주문 시 입력한 이름과 다르면 확인이 늦어질 수 있으니 가급적 동일하게
            입력해주세요.
          </p>
        ),
      },
      {
        question: '카드 결제는 안전한가요?',
        answer: (
          <p>
            카드 결제는 나이스페이먼츠 결제창을 통해 처리되며, 카드 정보는 사이트에 저장되지
            않습니다.
          </p>
        ),
      },
    ],
  },
  {
    title: '취소/환불',
    items: [
      {
        question: '신선식품인데 단순 변심으로 환불이 되나요?',
        answer: (
          <p>
            신선농산물은 특성상 청약철회(단순 변심 환불)가 제한될 수 있습니다. 정확한 적용 범위와
            처리 절차는{' '}
            <Link href="/refund-policy" className="link">
              환불정책
            </Link>{' '}
            페이지를 참고해주세요.
          </p>
        ),
      },
      {
        question: '상품에 하자가 있으면 어떻게 하나요?',
        answer: (
          <p>
            수령하신 상품이 파손됐거나 표시된 상품과 다른 경우 고객센터로 연락해주시면 확인 후
            반품/교환/환불을 도와드립니다. 이 경우 배송비는 판매자가 부담합니다.
          </p>
        ),
      },
    ],
  },
  {
    title: '리뷰/쿠폰/찜하기',
    items: [
      {
        question: '리뷰는 아무나 쓸 수 있나요?',
        answer: (
          <p>
            결제가 확인된 실제 구매 건에 한해 작성할 수 있습니다. 같은 상품을 재구매해 다시
            결제가 확인되면, 기존에 썼던 리뷰를 새로 고쳐 쓸 수 있습니다.
          </p>
        ),
      },
      {
        question: '쿠폰은 어떻게 사용하나요?',
        answer: (
          <p>
            주문서 작성 화면에서 쿠폰 코드를 입력하면 즉시 할인 금액을 확인할 수 있습니다.
            쿠폰마다 사용 기간, 최소 주문금액, 1인당 사용 가능 횟수 제한이 있을 수 있습니다.
          </p>
        ),
      },
      {
        question: '찜한 상품은 장바구니에 바로 담을 수 있나요?',
        answer: (
          <p>
            네,{' '}
            <Link href="/wishlist" className="link">
              찜한 상품
            </Link>{' '}
            목록에서 &lsquo;장바구니 담기&rsquo; 버튼을 누르면 바로 담을 수 있습니다. 옵션이 여러
            개인 상품은 재고가 있는 옵션 중 하나가 자동으로 담기며, 다른 옵션을 원하시면 상품
            상세 페이지에서 선택해주세요.
          </p>
        ),
      },
    ],
  },
];

export default async function FaqPage(): Promise<JSX.Element> {
  const { shippingFee, freeShippingThreshold } = await getShippingSettings();
  const FAQ_CATEGORIES = buildFaqCategories(shippingFee, freeShippingThreshold);

  return (
    <div>
      <h1 className="page-title">자주 묻는 질문</h1>
      <p className="caption mb-7 mt-1.5">
        찾으시는 답변이 없다면 고객센터로 문의해주세요.
      </p>
      <div className="flex flex-col gap-8">
        {FAQ_CATEGORIES.map((category) => (
          <section key={category.title}>
            <h2 className="eyebrow mb-3">{category.title}</h2>
            <div className="flex flex-col gap-2">
              {category.items.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-xl bg-gray-50 px-4 text-[15px] open:bg-brand-50"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="mr-1.5 font-extrabold text-brand-600">Q</span>
                      {item.question}
                    </span>
                    <ChevronDownIcon className="h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="pb-4 text-[14px] leading-relaxed text-gray-600">{item.answer}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
