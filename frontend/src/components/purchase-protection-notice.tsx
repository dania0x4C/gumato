import { HAS_PURCHASE_PROTECTION } from '@/lib/constants';

// 전자상거래법 제24조에 따라 결제(무통장입금) 전에 반드시 고지해야 하는 내용입니다.
export function PurchaseProtectionNotice(): JSX.Element | null {
  if (HAS_PURCHASE_PROTECTION) {
    return null;
  }

  return (
    <p className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
      본 쇼핑몰은 결제대금예치(에스크로), 소비자피해보상보험 또는 채무지급보증계약을 체결하고
      있지 않습니다. (전자상거래법 제24조에 따른 고지사항)
    </p>
  );
}
