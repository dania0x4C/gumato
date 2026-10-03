'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCartStore } from '@/store/cart-store';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import type { Product } from '@/lib/products';
import { ProductImage } from '@/components/product-image';
import { WishlistButton } from '@/components/wishlist-button';
import { CloseIcon, MinusIcon, PlusIcon } from '@/components/icons';

// 상품 상세의 구매 영역입니다. 상세 화면에는 "구매하기" 버튼 하나만 두고(스크롤해도 화면
// 아래에 고정), 누르면 아래에서 올라오는 시트에서 옵션·수량을 고른 뒤 장바구니에 담거나
// 바로 주문서로 이동합니다.
export function AddToCartButton({ product }: { product: Product }): JSX.Element {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const user = useAuthStore((state) => state.user);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [addToCartNotice, setAddToCartNotice] = useState<string | null>(null);
  // 첫 번째 옵션이 품절이어도 다른 옵션은 구매 가능할 수 있으므로,
  // 재고 있는 옵션을 우선 선택합니다. 전부 품절이면 첫 옵션을 기본값으로 둡니다.
  const [selectedOptionId, setSelectedOptionId] = useState(
    product.options.find((option) => option.inStock)?.id ?? product.options[0]?.id ?? '',
  );
  const [restockContact, setRestockContact] = useState('');
  const [restockSubmitted, setRestockSubmitted] = useState(false);
  const [restockError, setRestockError] = useState<string | null>(null);
  const [isSubmittingRestock, setIsSubmittingRestock] = useState(false);

  const selectedOption = product.options.find((option) => option.id === selectedOptionId);
  const hasOptions = product.options.length > 0;
  const productInStock = hasOptions
    ? product.options.some((option) => option.inStock)
    : product.inStock;
  const inStock = hasOptions ? (selectedOption?.inStock ?? false) : product.inStock;
  const lowStock = hasOptions ? (selectedOption?.lowStock ?? false) : product.lowStock;
  const unitPrice = selectedOption ? selectedOption.price : product.price;
  // 정확한 재고 수는 노출하지 않되, 실제 재고를 넘는 수량은 애초에 담을 수 없도록
  // 서버가 계산해 내려주는 상한(min(재고, 99))으로 "+" 버튼을 막습니다.
  const maxQuantity = Math.max(1, hasOptions ? (selectedOption?.maxOrderQuantity ?? 1) : product.maxOrderQuantity);

  // 옵션을 바꿨는데 이전에 골라둔 수량이 새 옵션의 상한을 넘으면 맞춰서 줄입니다.
  useEffect(() => {
    setQuantity((current) => Math.min(current, maxQuantity));
  }, [maxQuantity]);

  // 옵션을 바꾸면 재입고 알림 신청 대상도 바뀌므로 이전 신청 완료 상태를 초기화합니다.
  useEffect(() => {
    setRestockSubmitted(false);
    setRestockError(null);
  }, [selectedOptionId]);

  // 시트가 열려 있는 동안 뒤 화면이 같이 스크롤되지 않게 막습니다.
  useEffect(() => {
    if (!isSheetOpen) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isSheetOpen]);

  // 상품 페이지를 열어둔 채 시간이 지나거나 다른 사람이 먼저 담아가면, 화면에 표시된
  // 재고가 실제와 다를 수 있습니다. "담기"를 누르는 순간 최신 재고를 다시 확인해서,
  // 그 사이 품절됐다면 담지 않고, 줄어들었다면 담을 수 있는 만큼만 담습니다. 최종
  // 검증은 어차피 결제 시점에 서버가 다시 하지만, 체크아웃까지 가서야 알게 되는
  // 것보다 담는 시점에 바로 알려주는 편이 낫습니다.
  // "바로 구매하기"도 같은 확인을 거쳐 장바구니에 담은 뒤 주문서로 이동합니다. 주문서는
  // 장바구니를 그대로 주문하므로, 이전에 담아둔 다른 상품도 함께 보이며 거기서 뺄 수 있습니다.
  const handleClick = async (mode: 'cart' | 'buy'): Promise<void> => {
    if (isAdding) {
      return;
    }
    setAddToCartNotice(null);
    setIsAdding(true);
    try {
      const { data: freshProduct } = await apiClient.get<Product>(`/api/products/${product.id}`);
      const freshOption = hasOptions
        ? freshProduct.options.find((option) => option.id === selectedOptionId)
        : undefined;
      const freshInStock = hasOptions ? (freshOption?.inStock ?? false) : freshProduct.inStock;
      const freshMaxQuantity = hasOptions
        ? (freshOption?.maxOrderQuantity ?? 0)
        : freshProduct.maxOrderQuantity;

      if (!freshInStock) {
        setAddToCartNotice('방금 품절되었어요. 다른 옵션을 확인해주세요.');
        return;
      }

      const quantityToAdd = Math.min(quantity, freshMaxQuantity);
      if (quantityToAdd < quantity) {
        setQuantity(quantityToAdd);
        setAddToCartNotice(`재고가 줄어들어 ${quantityToAdd}개만 담았어요.`);
      }

      addItem({
        productId: product.id,
        productOptionId: selectedOption?.id,
        name: product.name,
        optionName: selectedOption?.name,
        price: selectedOption ? selectedOption.price : product.price,
        quantity: quantityToAdd,
      });
      if (mode === 'buy') {
        // 헤더의 장바구니 링크와 같은 기준입니다(회원은 마이페이지 주문서, 비회원은 비회원 주문서).
        router.push(user ? '/my-page' : '/guest-order');
        return;
      }
      setAdded(true);
      setTimeout(() => setAdded(false), 1500);
    } catch (err) {
      setAddToCartNotice(getErrorMessage(err, '재고 확인에 실패했습니다.'));
    } finally {
      setIsAdding(false);
    }
  };

  const handleRestockSubscribe = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!restockContact.trim() || isSubmittingRestock) {
      return;
    }
    setRestockError(null);
    setIsSubmittingRestock(true);
    try {
      await apiClient.post(`/api/products/${product.id}/restock-subscriptions`, {
        contact: restockContact.trim(),
        productOptionId: selectedOption?.id,
      });
      setRestockSubmitted(true);
    } catch (err) {
      setRestockError(getErrorMessage(err, '재입고 알림 신청에 실패했습니다.'));
    } finally {
      setIsSubmittingRestock(false);
    }
  };

  const restockForm = restockSubmitted ? (
    <p className="notice-brand">확인 메일을 보냈어요. 메일의 링크를 눌러야 신청이 완료돼요.</p>
  ) : (
    <form onSubmit={handleRestockSubscribe} className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-gray-700">재입고되면 메일로 알려드릴게요</p>
      <div className="flex gap-2">
        <input
          type="email"
          placeholder="이메일 주소"
          value={restockContact}
          onChange={(event) => setRestockContact(event.target.value)}
          className="field"
        />
        <button type="submit" disabled={isSubmittingRestock} className="btn btn-outline">
          {isSubmittingRestock ? '신청 중...' : '알림 신청'}
        </button>
      </div>
      {restockError && <p className="error-text">{restockError}</p>}
    </form>
  );

  return (
    <>
      {/* 상세 화면 하단 고정 구매 바입니다(쇼핑 기둥 폭 안에서 sticky). */}
      <div className="sticky bottom-0 z-30 -mx-4 mt-6 flex gap-2 border-t border-gray-100 bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <WishlistButton productId={product.id} />
        <button
          type="button"
          onClick={() => setIsSheetOpen(true)}
          className={`btn btn-lg flex-1 ${productInStock ? 'btn-primary' : 'btn-secondary'}`}
        >
          {productInStock ? '구매하기' : '품절 · 재입고 알림 받기'}
        </button>
      </div>

      {isSheetOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="상품 옵션 선택">
          <button
            type="button"
            className="absolute inset-0 bg-gray-900/50"
            onClick={() => setIsSheetOpen(false)}
            aria-label="닫기"
          />
          <div className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] w-full max-w-shop flex-col rounded-t-3xl bg-white shadow-sheet xl:mr-0 xl:w-1/2 xl:max-w-none">
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-gray-200" />
            <div className="flex items-center justify-between border-b border-gray-100 px-5 pb-3 pt-2">
              <p className="text-lg font-bold">상품 옵션 선택</p>
              <button
                type="button"
                onClick={() => setIsSheetOpen(false)}
                className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
                aria-label="닫기"
              >
                <CloseIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {hasOptions && (
                <>
                  <p className="mb-3 text-xl font-extrabold tracking-tight text-brand-600">옵션 선택</p>
                  <div className="panel">
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                        1
                      </span>
                      <span className="text-base font-bold">{product.name}</span>
                      <span className="ml-auto text-sm font-bold text-brand-600">
                        {selectedOption?.name}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {product.options.map((option) => {
                        const isSelected = option.id === selectedOptionId;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setSelectedOptionId(option.id)}
                            className={`flex min-h-[112px] flex-col rounded-xl p-4 text-left transition-colors ${
                              isSelected
                                ? 'bg-brand-600 text-white'
                                : 'bg-gray-100 text-gray-900 hover:bg-gray-200'
                            } ${option.inStock ? '' : 'opacity-60'}`}
                          >
                            <span className="flex gap-1">
                              {!option.inStock && (
                                <span className={`badge ${isSelected ? 'bg-white text-gray-700' : 'badge-gray'}`}>
                                  품절
                                </span>
                              )}
                              {option.inStock && option.lowStock && (
                                <span className={`badge ${isSelected ? 'bg-white text-accent-600' : 'badge-accent'}`}>
                                  품절임박
                                </span>
                              )}
                            </span>
                            <span className="mt-1.5 text-[17px] font-extrabold leading-snug tracking-tight">
                              {option.name}
                            </span>
                            <span className="price tabular mt-auto self-end pt-3 text-xl text-inherit">
                              {option.price.toLocaleString()}원
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {inStock ? (
                <div className="mt-5 flex items-center gap-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-gray-100">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-full w-full object-cover mix-blend-multiply"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold">
                      {product.name}
                      {selectedOption && (
                        <span className="font-medium text-gray-500"> · {selectedOption.name}</span>
                      )}
                    </p>
                    {lowStock && <p className="text-xs font-semibold text-accent-600">품절임박</p>}
                  </div>
                  <div className="flex h-10 items-center rounded-full border-[1.5px] border-gray-200">
                    <button
                      type="button"
                      onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                      disabled={quantity <= 1}
                      className="flex h-full w-9 items-center justify-center text-gray-500 disabled:text-gray-300"
                      aria-label="수량 감소"
                    >
                      <MinusIcon className="h-4 w-4" />
                    </button>
                    <span className="tabular w-7 text-center text-base font-extrabold">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}
                      disabled={quantity >= maxQuantity}
                      className="flex h-full w-9 items-center justify-center text-gray-500 disabled:text-gray-300"
                      aria-label="수량 증가"
                    >
                      <PlusIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5">{restockForm}</div>
              )}
              {addToCartNotice && <p className="notice-warn mt-4">{addToCartNotice}</p>}
            </div>

            <div className="border-t border-gray-100 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium text-gray-500">합계</span>
                <span className="price tabular text-[22px]">
                  {inStock ? (unitPrice * quantity).toLocaleString() : 0}원
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleClick('cart')}
                  disabled={!inStock || isAdding}
                  className="btn btn-lg btn-outline"
                >
                  {added ? '담았어요' : '장바구니'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleClick('buy')}
                  disabled={!inStock || isAdding}
                  className="btn btn-lg btn-primary"
                >
                  {isAdding ? '확인 중...' : '바로 구매하기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
