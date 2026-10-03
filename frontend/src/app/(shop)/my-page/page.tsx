'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { useCartStore } from '@/store/cart-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import {
  DETAIL_ADDRESS_MAX_LENGTH,
  DELIVERY_MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  buildShippingAddress,
  validateOrderForm,
  type FieldError,
  type OrderFormField,
} from '@/lib/form-validation';
import { openDaumPostcode, preloadDaumPostcodeScript } from '@/lib/daum-postcode';
import { MAX_CART_QUANTITY, SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from '@/lib/constants';
import { getOrderStatusLabel } from '@/lib/order-status';
import { getTrackingUrl } from '@/lib/courier-tracking';
import type { BankAccount } from '@/lib/bank-account';
import { isCardPaymentAvailable, requestCardPayment } from '@/lib/toss-payments';
import { DepositInfo } from '@/components/deposit-info';
import { PurchaseProtectionNotice } from '@/components/purchase-protection-notice';
import { FieldErrorText } from '@/components/field-error-text';
import { MinusIcon, PlusIcon } from '@/components/icons';
import { AvailableCoupons } from '@/components/available-coupons';

type PaymentMethod = 'BANK_TRANSFER' | 'CARD';

interface OrderItemSummary {
  productId: string;
  productName: string;
  optionName: string | null;
  unitPrice: number;
  quantity: number;
}

interface OrderSummary {
  id: string;
  status: string;
  itemsAmount: number;
  shippingFee: number;
  totalAmount: number;
  items: OrderItemSummary[];
  cancelReason: string | null;
  courier: string | null;
  trackingNumber: string | null;
  paymentDueAt: string | null;
  createdAt: string;
}

const CANCELABLE_BY_CUSTOMER = ['PENDING_PAYMENT', 'PAID'];

export default function MyPage(): JSX.Element {
  const user = useAuthStore((state) => state.user);
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const clearCart = useCartStore((state) => state.clear);

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [zonecode, setZonecode] = useState('');
  const [baseAddress, setBaseAddress] = useState('');
  const [detailAddress, setDetailAddress] = useState('');
  const [deliveryMessage, setDeliveryMessage] = useState('');
  const [depositorName, setDepositorName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);
  const [fieldError, setFieldError] = useState<FieldError<OrderFormField> | null>(null);
  const [depositInfo, setDepositInfo] = useState<{
    bankAccount: BankAccount | null;
    amount: number;
  } | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(
    null,
  );
  const [couponError, setCouponError] = useState<string | null>(null);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);

  // 관리자가 설정 화면에서 바꿀 수 있는 값이라 빌드 시점 상수 대신 서버에서 받아오되,
  // 조회 전/실패 시에는 마지막으로 알려진 기본값으로 미리보기를 보여줍니다. 실제
  // 배송비는 어차피 주문 생성 시 서버가 다시 계산합니다.
  const [shippingFee, setShippingFee] = useState(SHIPPING_FEE);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(FREE_SHIPPING_THRESHOLD);
  // 클릭 시점에 스크립트가 이미 로드되어 있어야 팝업 차단 없이 동기적으로 열립니다.
  useEffect(() => {
    preloadDaumPostcodeScript();
  }, []);
  useEffect(() => {
    apiClient
      .get<{ shippingFee: number; freeShippingThreshold: number }>('/api/settings')
      .then((response) => {
        setShippingFee(response.data.shippingFee);
        setFreeShippingThreshold(response.data.freeShippingThreshold);
      })
      .catch(() => undefined);
  }, []);

  const itemsTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const estimatedShippingFee = itemsTotal >= freeShippingThreshold || itemsTotal === 0 ? 0 : shippingFee;
  const discountAmount = appliedCoupon?.discountAmount ?? 0;
  const total = itemsTotal + estimatedShippingFee - discountAmount;
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - itemsTotal);

  const handleApplyCoupon = async (codeOverride?: string): Promise<void> => {
    const code = (codeOverride ?? couponCode).trim();
    if (!code || isApplyingCoupon) {
      return;
    }
    setCouponCode(code);
    setCouponError(null);
    setIsApplyingCoupon(true);
    try {
      const { data } = await apiClient.post<{ discountAmount: number }>('/api/coupons/preview', {
        code,
        itemsAmount: itemsTotal,
        recipientPhone: recipientPhone || undefined,
      });
      setAppliedCoupon({ code, discountAmount: data.discountAmount });
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(getErrorMessage(err, '쿠폰을 적용할 수 없습니다.'));
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = (): void => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError(null);
  };

  const loadOrders = (): void => {
    if (!user) {
      return;
    }
    apiClient
      .get<OrderSummary[]>('/api/orders')
      .then((response) => setOrders(response.data))
      .catch(() => setOrders([]));
  };

  useEffect(loadOrders, [user]);

  const handleAddressSearch = async (): Promise<void> => {
    try {
      const result = await openDaumPostcode();
      setZonecode(result.zonecode);
      setBaseAddress(result.address);
      setFieldError((current) => (current?.field === 'address' ? null : current));
    } catch (err) {
      setMessage(getErrorMessage(err, '주소 검색 서비스를 불러오지 못했습니다.'));
    }
  };

  const handleCheckout = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isCheckingOut) {
      return;
    }
    // 서버(CreateOrderDto)와 같은 규칙으로 먼저 확인합니다. 특히 우편번호·기본주소는 읽기
    // 전용 입력이라 브라우저 required 검사가 적용되지 않아, 여기서 막지 않으면 주소 검색 없이
    // 주문이 넘어갔습니다.
    const validationError = validateOrderForm({
      itemCount: items.length,
      recipientName,
      recipientPhone,
      zonecode,
      baseAddress,
      detailAddress,
      paymentMethod,
      depositorName,
      agreedToPolicy,
    });
    if (validationError) {
      // 장바구니가 비어 있는 경우처럼 특정 입력칸의 문제가 아니면 기존처럼 폼 아래에 보여줍니다.
      if (validationError.field === 'items') {
        setMessage(validationError.message);
      } else {
        setFieldError(validationError);
      }
      return;
    }
    setFieldError(null);
    setMessage(null);
    setDepositInfo(null);
    setIsCheckingOut(true);
    try {
      const shippingAddress = buildShippingAddress(zonecode, baseAddress, detailAddress);
      const { data: order } = await apiClient.post('/api/orders', {
        items: items.map((item) => ({
          productId: item.productId,
          productOptionId: item.productOptionId,
          quantity: item.quantity,
        })),
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim(),
        shippingAddress,
        deliveryMessage: deliveryMessage.trim() || undefined,
        couponCode: appliedCoupon?.code,
        agreedToRefundPolicy: agreedToPolicy,
      });
      const { data: payment } = await apiClient.post(
        '/api/payments',
        paymentMethod === 'CARD'
          ? { orderId: order.id, method: 'CARD' }
          : { orderId: order.id, depositorName: depositorName.trim() },
      );
      clearCart();
      setAgreedToPolicy(false);
      setZonecode('');
      setBaseAddress('');
      setDetailAddress('');
      setAppliedCoupon(null);
      setCouponCode('');

      if (paymentMethod === 'CARD') {
        try {
          const orderName =
            items.length > 1 ? `${items[0].name} 외 ${items.length - 1}건` : items[0].name;
          // 성공 시 토스 결제창으로 이동하므로, 아래 코드는 실행되지 않습니다.
          await requestCardPayment({
            amount: Number(order.totalAmount),
            orderId: payment.id,
            orderName,
            customerName: recipientName,
            successUrl: `${window.location.origin}/payments/card/success`,
            failUrl: `${window.location.origin}/payments/card/fail`,
          });
        } catch (err) {
          setMessage(
            `${getErrorMessage(err, '카드 결제창을 여는 데 실패했습니다.')} 주문은 접수되었으니, 잠시 후 다시 시도해주세요.`,
          );
          loadOrders();
        }
        return;
      }

      setMessage('주문이 접수되었습니다.');
      setDepositInfo({ bankAccount: payment.bankAccount ?? null, amount: Number(order.totalAmount) });
      loadOrders();
    } catch (err) {
      const errorMessage = getErrorMessage(err, '주문 처리 중 문제가 발생했습니다.');
      const isStaleCartItem =
        errorMessage.includes('찾을 수 없습니다') || errorMessage.includes('재고가 부족합니다');
      // 미리보기 이후 다른 주문이 먼저 몰려 쿠폰 한도가 그 사이 소진됐을 수 있습니다.
      // 쿠폰을 지워두지 않으면 같은 오류로 재시도가 계속 실패하기만 합니다.
      const isCouponConflict = errorMessage.includes('쿠폰');
      if (isCouponConflict) {
        setAppliedCoupon(null);
        setCouponCode('');
      }
      setMessage(
        isStaleCartItem
          ? `${errorMessage} 장바구니에 담긴 상품 정보가 최신이 아닐 수 있어요. 문제가 계속되면 장바구니를 비우고 다시 담아주세요.`
          : isCouponConflict
            ? `${errorMessage} 다른 주문과 겹쳐 쿠폰이 먼저 소진됐을 수 있어요. 쿠폰 적용이 해제되었으니 다시 시도해주세요.`
            : errorMessage,
      );
    } finally {
      setIsCheckingOut(false);
    }
  };

  const handleClearCart = (): void => {
    if (!window.confirm('장바구니를 비우시겠습니까?')) {
      return;
    }
    clearCart();
    setMessage(null);
  };

  const handleCancelOrder = async (orderId: string): Promise<void> => {
    const reason = window.prompt('취소 사유를 입력해주세요.');
    if (!reason) {
      return;
    }
    setOrderError(null);
    try {
      await apiClient.patch(`/api/orders/${orderId}/cancel`, { reason });
      loadOrders();
    } catch (err) {
      setOrderError(getErrorMessage(err, '주문 취소에 실패했습니다.'));
    }
  };

  if (!user) {
    return (
      <div className="py-20 text-center">
        <p className="text-lg font-bold">로그인이 필요해요</p>
        <p className="caption mt-1">로그인하면 장바구니와 주문내역을 볼 수 있어요.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/login" className="btn btn-primary">
            로그인
          </Link>
          <Link href="/login?mode=register" className="btn btn-secondary">
            회원가입
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <section className="rounded-2xl bg-brand-600 p-5 text-white">
        <p className="text-sm font-semibold text-brand-100">마이페이지</p>
        <p className="mt-1 text-[22px] font-extrabold tracking-tight">{user.name}님, 반가워요</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link href="/order-history" className="btn btn-md bg-white/15 text-white hover:bg-white/25">
            주문내역
          </Link>
          <Link href="/wishlist" className="btn btn-md bg-white/15 text-white hover:bg-white/25">
            찜한 상품
          </Link>
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h1 className="section-title">
            장바구니 <span className="text-brand-600">{items.length}</span>
          </h1>
          {items.length > 0 && (
            <button type="button" onClick={handleClearCart} className="btn-ghost">
              전체 삭제
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <div className="rounded-xl bg-gray-50 py-12 text-center">
            <p className="font-bold">장바구니가 비어 있어요</p>
            <Link href="/" className="btn btn-md btn-primary mt-4">
              상품 보러 가기
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-gray-100 rounded-xl bg-gray-50 px-4">
            {items.map((item) => (
              <li
                key={`${item.productId}:${item.productOptionId ?? ''}`}
                className="flex flex-col gap-3 py-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{item.name}</span>
                    {item.optionName && <span className="caption">{item.optionName}</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(item.productId, item.productOptionId)}
                    className="btn-ghost shrink-0"
                  >
                    삭제
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex h-9 items-center rounded-full border-[1.5px] border-gray-200 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.productId,
                          Math.max(1, item.quantity - 1),
                          item.productOptionId,
                        )
                      }
                      disabled={item.quantity <= 1}
                      className="flex h-full w-9 items-center justify-center text-gray-500 disabled:text-gray-300"
                      aria-label="수량 감소"
                    >
                      <MinusIcon className="h-4 w-4" />
                    </button>
                    <span className="tabular w-7 text-center font-extrabold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.productId,
                          Math.min(MAX_CART_QUANTITY, item.quantity + 1),
                          item.productOptionId,
                        )
                      }
                      disabled={item.quantity >= MAX_CART_QUANTITY}
                      className="flex h-full w-9 items-center justify-center text-gray-500 disabled:text-gray-300"
                      aria-label="수량 증가"
                    >
                      <PlusIcon className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="price tabular">{(item.price * item.quantity).toLocaleString()}원</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && remainingForFreeShipping > 0 && (
          <p className="mt-2 text-[13px] font-semibold text-brand-600">
            {remainingForFreeShipping.toLocaleString()}원 더 담으면 무료배송이에요
          </p>
        )}
      </section>

      {items.length > 0 && (
        <>
          <section className="mt-8">
            <h2 className="section-title mb-3">쿠폰</h2>
            <div className="flex gap-2">
              {appliedCoupon ? (
                <div className="flex h-12 flex-1 items-center justify-between rounded bg-brand-50 px-4 text-sm">
                  <span className="font-semibold text-brand-700">
                    {appliedCoupon.code} 적용 · -{appliedCoupon.discountAmount.toLocaleString()}원
                  </span>
                  <button type="button" onClick={handleRemoveCoupon} className="btn-ghost">
                    취소
                  </button>
                </div>
              ) : (
                <>
                  <input
                    placeholder="쿠폰 코드 입력"
                    value={couponCode}
                    onChange={(event) => setCouponCode(event.target.value)}
                    className="field flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    disabled={isApplyingCoupon}
                    className="btn btn-secondary"
                  >
                    {isApplyingCoupon ? '확인 중...' : '적용'}
                  </button>
                </>
              )}
            </div>
            {couponError && <p className="error-text mt-2">{couponError}</p>}
            {!appliedCoupon && (
              <div className="mt-3">
                <AvailableCoupons onSelect={(code) => void handleApplyCoupon(code)} />
              </div>
            )}
          </section>

          {/* 입력을 고치기 시작하면 이전 칸별 안내 문구는 지웁니다. */}
          <form onSubmit={handleCheckout} onChange={() => setFieldError(null)} className="mt-8">
            <h2 className="section-title mb-3">배송 정보</h2>
            <div className="flex flex-col gap-2.5">
              <div>
                <input
                  placeholder="받는 분 이름"
                  value={recipientName}
                  onChange={(event) => setRecipientName(event.target.value)}
                  autoComplete="name"
                  className="field"
                  maxLength={NAME_MAX_LENGTH}
                  required
                />
                <FieldErrorText message={fieldError?.field === 'recipientName' ? fieldError.message : null} />
              </div>
              <div>
                <input
                  type="tel"
                  inputMode="tel"
                  placeholder="연락처 (예: 010-1234-5678)"
                  value={recipientPhone}
                  onChange={(event) => setRecipientPhone(event.target.value)}
                  pattern="0\d{1,2}-?\d{3,4}-?\d{4}"
                  title="올바른 전화번호 형식으로 입력해주세요. (예: 010-1234-5678)"
                  autoComplete="tel"
                  className="field"
                  required
                />
                <FieldErrorText message={fieldError?.field === 'recipientPhone' ? fieldError.message : null} />
              </div>
              <div className="flex gap-2">
                <input
                  placeholder="우편번호"
                  value={zonecode}
                  readOnly
                  className="field w-28"
                  required
                />
                <button type="button" onClick={handleAddressSearch} className="btn btn-outline">
                  주소 검색
                </button>
              </div>
              <div>
                <input
                  placeholder="기본주소"
                  value={baseAddress}
                  readOnly
                  className="field"
                  required
                />
                <FieldErrorText message={fieldError?.field === 'address' ? fieldError.message : null} />
              </div>
              <input
                placeholder="상세주소 (동/호수 등)"
                value={detailAddress}
                onChange={(event) => setDetailAddress(event.target.value)}
                autoComplete="address-line2"
                className="field"
                maxLength={DETAIL_ADDRESS_MAX_LENGTH}
              />
              <div>
                <input
                  placeholder="배송 메시지 (선택) 예: 문 앞에 놓아주세요"
                  value={deliveryMessage}
                  onChange={(event) => setDeliveryMessage(event.target.value)}
                  autoComplete="off"
                  className="field"
                  maxLength={DELIVERY_MESSAGE_MAX_LENGTH}
                />
                <p className="caption mt-1.5">기사님께 전달돼요. 배송시간·배송일 지정은 어려워요.</p>
              </div>
            </div>

            <h2 className="section-title mb-3 mt-8">결제 수단</h2>
            {isCardPaymentAvailable() && (
              <div className="mb-2.5 grid grid-cols-2 gap-2">
                {(
                  [
                    ['BANK_TRANSFER', '무통장입금'],
                    ['CARD', '카드 결제'],
                  ] as const
                ).map(([method, label]) => (
                  <label
                    key={method}
                    className={`flex h-12 cursor-pointer items-center justify-center rounded text-[15px] font-semibold transition-colors ${
                      paymentMethod === method
                        ? 'bg-brand-600 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === method}
                      onChange={() => setPaymentMethod(method)}
                      className="sr-only"
                    />
                    {label}
                  </label>
                ))}
              </div>
            )}
            {paymentMethod === 'BANK_TRANSFER' && (
              <div>
                <input
                  placeholder="입금자명"
                  value={depositorName}
                  onChange={(event) => setDepositorName(event.target.value)}
                  autoComplete="off"
                  className="field"
                  maxLength={NAME_MAX_LENGTH}
                  required
                />
                <FieldErrorText message={fieldError?.field === 'depositorName' ? fieldError.message : null} />
              </div>
            )}

            <h2 className="section-title mb-3 mt-8">결제 금액</h2>
            <dl className="flex flex-col gap-2 rounded-xl bg-gray-50 p-4 text-[15px]">
              <div className="flex justify-between">
                <dt className="text-gray-500">상품 금액</dt>
                <dd className="tabular font-semibold">{itemsTotal.toLocaleString()}원</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">배송비</dt>
                <dd className="tabular font-semibold">
                  {estimatedShippingFee === 0 ? '무료' : `${estimatedShippingFee.toLocaleString()}원`}
                </dd>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-brand-700">
                  <dt>쿠폰 할인</dt>
                  <dd className="tabular font-semibold">-{discountAmount.toLocaleString()}원</dd>
                </div>
              )}
              <div className="mt-1 flex items-center justify-between border-t border-gray-200 pt-3">
                <dt className="font-bold">총 결제 금액</dt>
                <dd className="price tabular text-[22px] text-brand-700">{total.toLocaleString()}원</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-col gap-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-gray-700">
                <input
                  type="checkbox"
                  checked={agreedToPolicy}
                  onChange={(event) => setAgreedToPolicy(event.target.checked)}
                  required
                  className="check mt-0.5"
                />
                <span>
                  신선식품 특성상 단순 변심에 의한 청약철회가 제한될 수 있음을 확인했으며,{' '}
                  <Link href="/refund-policy" target="_blank" className="font-semibold underline">
                    환불정책
                  </Link>
                  에 동의합니다. (필수)
                </span>
              </label>
              <FieldErrorText message={fieldError?.field === 'agreedToPolicy' ? fieldError.message : null} />
              <PurchaseProtectionNotice />
            </div>

            <button type="submit" disabled={isCheckingOut} className="btn btn-lg btn-primary mt-6 w-full">
              {isCheckingOut
                ? '처리 중...'
                : `${total.toLocaleString()}원 ${paymentMethod === 'CARD' ? '카드로 결제하기' : '주문하기'}`}
            </button>
          </form>
        </>
      )}
      {message && <p className="notice-warn mt-4">{message}</p>}
      {depositInfo && (
        <div className="mt-4">
          <DepositInfo bankAccount={depositInfo.bankAccount} amount={depositInfo.amount} />
        </div>
      )}

      <div className="divider -mx-4 mt-10" />
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">최근 주문</h2>
          <Link href="/order-history" className="link text-sm">
            전체 보기
          </Link>
        </div>
        {orderError && <p className="error-text mb-2">{orderError}</p>}
        {orders.length === 0 ? (
          <p className="rounded-xl bg-gray-50 py-10 text-center text-sm text-gray-500">주문 내역이 없어요.</p>
        ) : (
          (() => {
            const order = orders[0];
            return (
              <div className="rounded-xl bg-gray-50 p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="badge badge-soft">{getOrderStatusLabel(order.status)}</span>
                  {CANCELABLE_BY_CUSTOMER.includes(order.status) && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(order.id)}
                      className="btn btn-sm btn-danger"
                    >
                      주문 취소
                    </button>
                  )}
                </div>
                <ul className="mt-3 flex flex-col gap-1 text-[14px] text-gray-700">
                  {order.items.map((item) => (
                    <li key={`${item.productId}:${item.optionName ?? ''}`} className="flex justify-between gap-2">
                      <span className="truncate">
                        {item.productName}
                        {item.optionName && ` (${item.optionName})`} × {item.quantity}
                      </span>
                      <span className="tabular shrink-0">
                        {(item.unitPrice * item.quantity).toLocaleString()}원
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center justify-between border-t border-gray-200 pt-3">
                  <span className="caption">
                    배송비 {order.shippingFee === 0 ? '무료' : `${order.shippingFee.toLocaleString()}원`}
                  </span>
                  <span className="price tabular text-base">{order.totalAmount.toLocaleString()}원</span>
                </div>
                {order.status === 'CANCELED' && order.cancelReason && (
                  <p className="caption mt-2">취소 사유: {order.cancelReason}</p>
                )}
                {order.trackingNumber && (
                  <p className="caption mt-2">
                    배송: {order.courier} {order.trackingNumber}
                    {order.courier &&
                      (() => {
                        const trackingUrl = getTrackingUrl(order.courier, order.trackingNumber);
                        return trackingUrl ? (
                          <>
                            {' · '}
                            <a
                              href={trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link"
                            >
                              배송조회
                            </a>
                          </>
                        ) : null;
                      })()}
                  </p>
                )}
                {order.status === 'PENDING_PAYMENT' && order.paymentDueAt && (
                  <p className="mt-2 text-[13px] font-semibold text-accent-600">
                    {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지 입금해주세요 (기한이
                    지나면 자동 취소돼요)
                  </p>
                )}
              </div>
            );
          })()
        )}
      </section>
    </div>
  );
}
