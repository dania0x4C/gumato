'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

export interface StockAdjustTarget {
  productId: string;
  optionId: string | null;
  label: string;
  currentStock: number;
}

type Direction = 'increase' | 'decrease';

// 사유마다 재고가 늘어나는지 줄어드는지 정해져 있습니다(백엔드 ADJUSTMENT_REASON_DIRECTION과 같음).
const REASONS: Array<{ value: string; label: string; direction: Direction | 'any' }> = [
  { value: 'RESTOCK', label: '입고', direction: 'increase' },
  { value: 'RETURN', label: '반품 입고(재판매 가능)', direction: 'increase' },
  { value: 'DISPOSAL', label: '폐기(신선도 저하 등)', direction: 'decrease' },
  { value: 'DAMAGE', label: '파손', direction: 'decrease' },
  { value: 'STOCKTAKE', label: '실사 보정(실제 수량과 맞추기)', direction: 'any' },
];

// 재고를 "최종 수량"으로 덮어쓰면 화면을 보는 사이 들어온 주문 차감분이 사라지므로, 늘리거나
// 줄일 수량만 입력받습니다. 서버가 그 시점의 최신 재고에 더합니다.
export function StockAdjustModal({
  target,
  onClose,
  onDone,
}: {
  target: StockAdjustTarget;
  onClose: () => void;
  onDone: () => void;
}): JSX.Element {
  const [reason, setReason] = useState('RESTOCK');
  const [stocktakeDirection, setStocktakeDirection] = useState<Direction>('increase');
  const [quantity, setQuantity] = useState('');
  const [memo, setMemo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selected = REASONS.find((candidate) => candidate.value === reason) ?? REASONS[0];
  const direction: Direction =
    selected.direction === 'any' ? stocktakeDirection : selected.direction;
  const amount = Number(quantity);
  const delta = direction === 'increase' ? amount : -amount;

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('수량을 1 이상의 정수로 입력해주세요.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const path = target.optionId
        ? `/api/admin/products/${target.productId}/options/${target.optionId}/stock-adjustments`
        : `/api/admin/products/${target.productId}/stock-adjustments`;
      await apiClient.post(path, { delta, reason, memo: memo.trim() || undefined });
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, '재고 조정에 실패했습니다.'));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="overlay">
      <div className="modal-panel max-w-sm">
        <h2 className="mb-1 text-base font-bold">재고 조정</h2>
        <p className="mb-4 text-xs text-gray-500">
          {target.label} · 현재 {target.currentStock}개 (조정 시점의 최신 재고 기준으로 반영돼요)
        </p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs text-gray-500">
            사유
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="field"
            >
              {REASONS.map((candidate) => (
                <option key={candidate.value} value={candidate.value}>
                  {candidate.label}
                </option>
              ))}
            </select>
          </label>
          {selected.direction === 'any' && (
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(['increase', 'decrease'] as const).map((value) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded px-2 py-2 text-center font-semibold ${
                    stocktakeDirection === value
                      ? 'bg-brand-600 text-white'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  <input
                    type="radio"
                    name="stocktakeDirection"
                    checked={stocktakeDirection === value}
                    onChange={() => setStocktakeDirection(value)}
                    className="sr-only"
                  />
                  {value === 'increase' ? '늘리기 (+)' : '줄이기 (−)'}
                </label>
              ))}
            </div>
          )}
          <label className="flex flex-col gap-1 text-xs text-gray-500">
            {direction === 'increase' ? '늘릴 수량' : '줄일 수량'}
            <input
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="field"
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-gray-500">
            메모 (선택)
            <input
              type="text"
              value={memo}
              onChange={(event) => setMemo(event.target.value)}
              maxLength={200}
              placeholder="예: 거래처 A 입고분, 냉장고 고장으로 폐기"
              className="field"
            />
          </label>
          {amount > 0 && (
            <p className="text-xs text-gray-600">
              반영 후 예상 재고: {Math.max(target.currentStock + delta, 0)}개
            </p>
          )}
          {error && <p className="error-text">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary btn-md">
              취소
            </button>
            <button type="submit" disabled={isSubmitting} className="btn btn-primary btn-md">
              {isSubmitting ? '반영 중...' : '반영'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
