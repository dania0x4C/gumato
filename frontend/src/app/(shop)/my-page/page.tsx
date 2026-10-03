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
      <div>
        <p className="mb-4 text-gray-600">로그인 후 이용할 수 있는 페이지입니다.</p>
        <div className="flex gap-3">
          <Link href="/login" className="text-brand-700 underline">
            로그인 하러 가기
          </Link>
          <Link href="/login?mode=register" className="text-gray-500 underline">
            회원가입 하러 가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-10 md:grid-cols-2">
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-xl font-bold">장바구니</h1>
          {items.length > 0 && (
            <button type="button" onClick={handleClearCart} className="text-xs text-gray-400 underline">
              장바구니 비우기
            </button>
          )}
        </div>
        {items.length === 0 && <p className="text-sm text-gray-500">장바구니가 비어있습니다.</p>}
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={`${item.productId}:${item.productOptionId ?? ''}`}
              className="flex items-center justify-between rounded border border-gray-200 px-3 py-2"
            >
              <span>
                {item.name}
                {item.optionName && (
                  <span className="ml-1 text-xs text-gray-500">({item.optionName})</span>
                )}
              </span>
              <div className="flex items-center gap-3">
                <div className="flex items-center rounded border border-gray-300">
                  <button
                    type="button"
                    onClick={() =>
                      updateQuantity(
                        item.productId,
                        Math.max(1, item.quantity - 1),
                        item.productOptionId,
                      )
                    }
                    className="px-2 text-gray-500"
                    aria-label="수량 감소"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-sm">{item.quantity}</span>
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
                    className="px-2 text-gray-500 disabled:text-gray-300"
                    aria-label="수량 증가"
                  >
                    +
                  </button>
                </div>
                <span>{(item.price * item.quantity).toLocaleString()}원</span>
                <button
                  type="button"
                  onClick={() => removeItem(item.productId, item.productOptionId)}
                  className="text-xs text-gray-400"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
        {items.length > 0 && (
          <div className="mt-4 border-t border-gray-200 pt-4">
            <div className="mb-1 flex justify-between text-sm text-gray-500">
              <span>상품 금액</span>
              <span>{itemsTotal.toLocaleString()}원</span>
            </div>
            <div className="mb-1 flex justify-between text-sm text-gray-500">
              <span>배송비</span>
              <span>{estimatedShippingFee === 0 ? '무료' : `${estimatedShippingFee.toLocaleString()}원`}</span>
            </div>
            {remainingForFreeShipping > 0 && (
              <p className="mb-2 text-right text-xs text-brand-700">
                {remainingForFreeShipping.toLocaleString()}원 더 담으면 무료배송이에요!
              </p>
            )}
            <div className="mb-3 flex gap-2">
              {appliedCoupon ? (
                <div className="flex flex-1 items-center justify-between rounded border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
                  <span className="font-medium text-brand-700">
                    {appliedCoupon.code} 적용됨 (-{appliedCoupon.discountAmount.toLocaleString()}원)
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="text-xs text-gray-500 underline"
                  >
                    취소
                  </button>
                </div>
              ) : (
                <>
                  <input
                    placeholder="쿠폰 코드"
                    value={couponCode}
                    onChange={(event) => setCouponCode(event.target.value)}
                    className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    disabled={isApplyingCoupon}
                    className="whitespace-nowrap rounded border border-gray-300 px-3 py-2 text-sm disabled:text-gray-300"
                  >
                    {isApplyingCoupon ? '확인 중...' : '쿠폰 적용'}
                  </button>
                </>
              )}
            </div>
            {couponError && <p className="mb-2 text-xs text-red-500">{couponError}</p>}
            {!appliedCoupon && (
              <div className="mb-3">
                <AvailableCoupons onSelect={(code) => void handleApplyCoupon(code)} />
              </div>
            )}
            {discountAmount > 0 && (
              <div className="mb-1 flex justify-between text-sm text-brand-700">
                <span>쿠폰 할인</span>
                <span>-{discountAmount.toLocaleString()}원</span>
              </div>
            )}
            <p className="mb-3 text-right font-bold">합계 {total.toLocaleString()}원</p>
            {/* 입력을 고치기 시작하면 이전 칸별 안내 문구는 지웁니다. */}
            <form
              onSubmit={handleCheckout}
              onChange={() => setFieldError(null)}
              className="flex flex-col gap-2"
            >
              <input
                placeholder="받는 분 이름"
                value={recipientName}
                onChange={(event) => setRecipientName(event.target.value)}
                autoComplete="name"
                className="rounded border border-gray-300 px-3 py-2"
                maxLength={NAME_MAX_LENGTH}
                required
              />
              <FieldErrorText message={fieldError?.field === 'recipientName' ? fieldError.message : null} />
              <input
                type="tel"
                inputMode="tel"
                placeholder="연락처 (예: 010-1234-5678)"
                value={recipientPhone}
                onChange={(event) => setRecipientPhone(event.target.value)}
                pattern="0\d{1,2}-?\d{3,4}-?\d{4}"
                title="올바른 전화번호 형식으로 입력해주세요. (예: 010-1234-5678)"
                autoComplete="tel"
                className="rounded border border-gray-300 px-3 py-2"
                required
              />
              <FieldErrorText message={fieldError?.field === 'recipientPhone' ? fieldError.message : null} />
              <div className="flex gap-2">
                <input
                  placeholder="우편번호"
                  value={zonecode}
                  readOnly
                  className="w-24 rounded border border-gray-300 bg-gray-50 px-3 py-2"
                  required
                />
                <button
                  type="button"
                  onClick={handleAddressSearch}
                  className="whitespace-nowrap rounded border border-gray-300 px-3 py-2 text-sm"
                >
                  주소 검색
                </button>
              </div>
              <input
                placeholder="기본주소"
                value={baseAddress}
                readOnly
                className="rounded border border-gray-300 bg-gray-50 px-3 py-2"
                required
              />
              <FieldErrorText message={fieldError?.field === 'address' ? fieldError.message : null} />
              <input
                placeholder="상세주소 (동/호수 등)"
                value={detailAddress}
                onChange={(event) => setDetailAddress(event.target.value)}
                autoComplete="address-line2"
                className="rounded border border-gray-300 px-3 py-2"
                maxLength={DETAIL_ADDRESS_MAX_LENGTH}
              />
              <input
                placeholder="배송 메시지 (선택) 예: 문 앞에 놓아주세요"
                value={deliveryMessage}
                onChange={(event) => setDeliveryMessage(event.target.value)}
                autoComplete="off"
                className="rounded border border-gray-300 px-3 py-2"
                maxLength={DELIVERY_MESSAGE_MAX_LENGTH}
              />
              <p className="-mt-1 text-xs text-gray-400">기사님께 전달할 메시지예요. 배송시간·배송일 지정은 어려워요.</p>
              {isCardPaymentAvailable() && (
                <div className="flex gap-2 text-sm">
                  <label className="flex flex-1 items-center gap-2 rounded border border-gray-300 px-3 py-2">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'BANK_TRANSFER'}
                      onChange={() => setPaymentMethod('BANK_TRANSFER')}
                    />
                    무통장입금
                  </label>
                  <label className="flex flex-1 items-center gap-2 rounded border border-gray-300 px-3 py-2">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'CARD'}
                      onChange={() => setPaymentMethod('CARD')}
                    />
                    카드 결제
                  </label>
                </div>
              )}
              {paymentMethod === 'BANK_TRANSFER' && (
                <input
                  placeholder="무통장 입금자명"
                  value={depositorName}
                  onChange={(event) => setDepositorName(event.target.value)}
                  autoComplete="off"
                  className="rounded border border-gray-300 px-3 py-2"
                  maxLength={NAME_MAX_LENGTH}
                  required
                />
              )}
              <FieldErrorText message={fieldError?.field === 'depositorName' ? fieldError.message : null} />
              <label className="flex items-start gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={agreedToPolicy}
                  onChange={(event) => setAgreedToPolicy(event.target.checked)}
                  required
                  className="mt-0.5"
                />
                <span>
                  신선식품 특성상 단순 변심에 의한 청약철회가 제한될 수 있음을 확인했으며,{' '}
                  <Link href="/refund-policy" target="_blank" className="underline">
                    환불정책
                  </Link>
                  에 동의합니다.
                </span>
              </label>
              <FieldErrorText message={fieldError?.field === 'agreedToPolicy' ? fieldError.message : null} />
              <PurchaseProtectionNotice />
              <button
                type="submit"
                disabled={isCheckingOut}
                className="rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300"
              >
                {isCheckingOut
                  ? '처리 중...'
                  : paymentMethod === 'CARD'
                    ? '카드로 결제하기'
                    : '주문하기'}
              </button>
            </form>
          </div>
        )}
        {message && <p className="mt-4 text-sm text-gray-600">{message}</p>}
        {depositInfo && (
          <div className="mt-4">
            <DepositInfo bankAccount={depositInfo.bankAccount} amount={depositInfo.amount} />
          </div>
        )}
      </section>
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">최근 주문</h2>
          <Link href="/order-history" className="text-sm text-brand-700 underline">
            전체 주문내역 보기
          </Link>
        </div>
        {orderError && <p className="mb-2 text-sm text-red-500">{orderError}</p>}
        {orders.length === 0 ? (
          <p className="text-sm text-gray-500">주문 내역이 없습니다.</p>
        ) : (
          (() => {
            const order = orders[0];
            return (
              <div className="rounded border border-gray-200 px-3 py-2 text-sm">
                <div className="flex items-center justify-between">
                  <p className="font-medium">{getOrderStatusLabel(order.status)}</p>
                  {CANCELABLE_BY_CUSTOMER.includes(order.status) && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(order.id)}
                      className="text-xs text-red-500"
                    >
                      주문 취소
                    </button>
                  )}
                </div>
                <ul className="mt-1 flex flex-col gap-0.5 text-xs text-gray-500">
                  {order.items.map((item) => (
                    <li key={`${item.productId}:${item.optionName ?? ''}`}>
                      {item.productName}
                      {item.optionName && ` (${item.optionName})`} x {item.quantity} -{' '}
                      {(item.unitPrice * item.quantity).toLocaleString()}원
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-gray-400">
                  상품 금액 {order.itemsAmount.toLocaleString()}원 + 배송비{' '}
                  {order.shippingFee === 0 ? '무료' : `${order.shippingFee.toLocaleString()}원`}
                </p>
                <p className="font-medium text-gray-700">
                  합계 {order.totalAmount.toLocaleString()}원
                </p>
                {order.status === 'CANCELED' && order.cancelReason && (
                  <p className="text-xs text-gray-400">취소 사유: {order.cancelReason}</p>
                )}
                {order.trackingNumber && (
                  <p className="text-xs text-gray-400">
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
                              className="text-brand-700 underline"
                            >
                              배송조회
                            </a>
                          </>
                        ) : null;
                      })()}
                  </p>
                )}
                {order.status === 'PENDING_PAYMENT' && order.paymentDueAt && (
                  <p className="text-xs text-amber-600">
                    입금 기한: {new Date(order.paymentDueAt).toLocaleString('ko-KR')}까지 (기한이
                    지나면 자동 취소됩니다)
                  </p>
                )}
                {orders.length > 1 && (
                  <p className="mt-2 text-xs text-gray-400">
                    이전 주문 {orders.length - 1}건 더 있음 —{' '}
                    <Link href="/order-history" className="underline">
                      전체 보기
                    </Link>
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
