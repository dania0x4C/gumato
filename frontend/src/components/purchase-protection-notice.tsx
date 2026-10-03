import { HAS_PURCHASE_PROTECTION } from '@/lib/constants';
import { InfoIcon } from '@/components/icons';

// 전자상거래법 제24조에 따라 결제(무통장입금) 전에 반드시 고지해야 하는 내용입니다.
export function PurchaseProtectionNotice(): JSX.Element | null {
  if (HAS_PURCHASE_PROTECTION) {
    return null;
  }

  return (
    <p className="flex gap-2 text-[12px] leading-relaxed text-gray-500">
      <InfoIcon className="mt-px h-4 w-4 shrink-0 text-gray-400" />
      <span>
        본 쇼핑몰은 결제대금예치(에스크로), 소비자피해보상보험 또는 채무지급보증계약을 체결하고
        있지 않습니다. (전자상거래법 제24조에 따른 고지사항)
      </span>
    </p>
  );
}
