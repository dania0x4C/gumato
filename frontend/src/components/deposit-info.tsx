import { type BankAccount, isBankAccountConfigured } from '@/lib/bank-account';

export function DepositInfo({
  bankAccount,
  amount,
}: {
  bankAccount: BankAccount | null | undefined;
  amount: number;
}): JSX.Element {
  if (!isBankAccountConfigured(bankAccount)) {
    return (
      <div className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
        입금 계좌 정보를 불러오지 못했습니다. 고객센터로 문의해주세요.
      </div>
    );
  }

  return (
    <div className="rounded border border-brand-100 bg-brand-50 p-4 text-sm">
      <p className="mb-2 font-bold text-brand-700">입금 계좌 안내</p>
      <p className="text-base font-medium">
        {bankAccount.bankName} {bankAccount.accountNumber} ({bankAccount.accountHolder})
      </p>
      <p className="mt-1 font-medium text-gray-700">입금하실 금액 {amount.toLocaleString()}원</p>
      <p className="mt-2 text-xs text-gray-500">
        주문 시 입력한 입금자명과 실제 입금자명이 같아야 빠르게 확인됩니다. 입금 확인 후 배송이
        시작됩니다.
      </p>
    </div>
  );
}
