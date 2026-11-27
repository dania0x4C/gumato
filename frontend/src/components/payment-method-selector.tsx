import type { OnlinePaymentMethod } from '@/lib/nicepay';
import { usePaymentConfig } from '@/lib/payment-config';

const OPTIONS: Array<{ method: OnlinePaymentMethod; label: string; description: string }> = [
  {
    method: 'VIRTUAL_ACCOUNT',
    label: '가상계좌',
    description: '전용 계좌로 입금하면 자동으로 확인돼요',
  },
  { method: 'CARD', label: '카드·간편결제', description: '신용·체크카드, 간편결제' },
];

// 체크아웃의 결제수단 선택입니다. 두 결제수단 모두 나이스페이먼츠 결제창으로 진행됩니다.
export function PaymentMethodSelector({
  value,
  onChange,
}: {
  value: OnlinePaymentMethod;
  onChange: (method: OnlinePaymentMethod) => void;
}): JSX.Element {
  const paymentConfig = usePaymentConfig();
  return (
    <>
      {paymentConfig?.testMode && (
        <p className="mb-2 rounded bg-accent-50 px-3 py-2 text-xs font-semibold text-accent-600">
          테스트 결제 모드입니다. 실제로 결제되지 않으며, 주문한 상품은 발송되지 않아요.
        </p>
      )}
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        {OPTIONS.map((option) => (
          <label
            key={option.method}
            className={`flex min-h-12 cursor-pointer flex-col items-center justify-center rounded px-2 py-2 text-center transition-colors ${
              value === option.method
                ? 'bg-brand-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              checked={value === option.method}
              onChange={() => onChange(option.method)}
              className="sr-only"
            />
            <span className="text-[15px] font-semibold">{option.label}</span>
            <span
              className={`text-[11px] ${value === option.method ? 'text-white/80' : 'text-gray-500'}`}
            >
              {option.description}
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
