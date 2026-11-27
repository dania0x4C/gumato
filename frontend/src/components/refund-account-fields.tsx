import { BANK_OPTIONS } from '@/lib/bank-codes';
import type { RefundAccountInput } from '@/lib/payments';

export const EMPTY_REFUND_ACCOUNT: RefundAccountInput = {
  bankCode: '',
  accountNumber: '',
  holderName: '',
};

export const isRefundAccountFilled = (account: RefundAccountInput): boolean =>
  Boolean(
    account.bankCode &&
    account.accountNumber.replace(/[^0-9]/g, '').length >= 8 &&
    account.holderName.trim(),
  );

// 가상계좌 결제는 결제수단으로 돈을 되돌릴 수 없어, 환불받을 본인 계좌를 받습니다. 계좌번호와
// 예금주가 맞지 않으면 결제사가 환불을 거절하므로 정확히 입력하도록 안내합니다.
export function RefundAccountFields({
  value,
  onChange,
  required = true,
}: {
  value: RefundAccountInput;
  onChange: (next: RefundAccountInput) => void;
  // 관리자 화면에서 고객이 이미 계좌를 남긴 경우처럼, 비워둬도 되는 경우 false로 둡니다.
  required?: boolean;
}): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl bg-gray-50 p-3">
      <legend className="px-1 text-xs font-semibold text-gray-600">환불받을 계좌</legend>
      <select
        value={value.bankCode}
        onChange={(event) => onChange({ ...value, bankCode: event.target.value })}
        className="field"
        required={required}
        aria-label="환불받을 은행"
      >
        <option value="" disabled>
          은행 선택
        </option>
        {BANK_OPTIONS.map((bank) => (
          <option key={bank.code} value={bank.code}>
            {bank.name}
          </option>
        ))}
      </select>
      <input
        inputMode="numeric"
        placeholder="계좌번호 (숫자만)"
        value={value.accountNumber}
        onChange={(event) => onChange({ ...value, accountNumber: event.target.value })}
        className="field"
        required={required}
        aria-label="환불받을 계좌번호"
      />
      <input
        placeholder="예금주"
        value={value.holderName}
        onChange={(event) => onChange({ ...value, holderName: event.target.value })}
        className="field"
        required={required}
        maxLength={60}
        aria-label="예금주"
      />
      <p className="text-[11px] text-gray-500">
        계좌번호와 예금주가 일치하지 않으면 환불이 거절될 수 있어요. 환불금은 영업일 기준 2일 안에
        입금됩니다.
      </p>
    </fieldset>
  );
}
