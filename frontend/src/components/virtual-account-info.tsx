import type { VirtualAccount } from '@/lib/payments';

// 결제사(나이스페이)가 발급한 가상계좌 입금 안내입니다. 이 계좌로 입금하면 자동으로 결제가 확인됩니다.
export function VirtualAccountInfo({
  account,
  amount,
}: {
  account: VirtualAccount;
  amount: number;
}): JSX.Element {
  return (
    <div className="rounded-xl bg-brand-50 p-4 text-left text-sm">
      <p className="eyebrow mb-2">입금 계좌 안내</p>
      <p className="text-lg font-extrabold tracking-tight">
        {account.bankName} <span className="tabular">{account.accountNumber}</span>
      </p>
      <p className="mt-1 font-medium text-gray-700">
        입금하실 금액 <span className="tabular">{amount.toLocaleString()}</span>원
        {account.holderName && (
          <span className="text-gray-500"> · 예금주 {account.holderName}</span>
        )}
      </p>
      {account.dueAt && (
        <p className="mt-1 text-xs font-semibold text-accent-600">
          {new Date(account.dueAt).toLocaleString('ko-KR')}까지 입금해주세요. 기한이 지나면 주문이
          자동 취소됩니다.
        </p>
      )}
      <p className="mt-2 text-xs text-gray-500">
        정확한 금액을 입금하면 자동으로 확인되어 문자로 알려드려요. 입금자명은 달라도 됩니다.
      </p>
    </div>
  );
}
