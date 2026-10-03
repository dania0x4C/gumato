'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCartStore } from '@/store/cart-store';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import {
  DETAIL_ADDRESS_MAX_LENGTH,
  DELIVERY_MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  buildShippingAddress,
  normalizeEmail,
  validateOrderForm,
  type FieldError,
  type OrderFormField,
} from '@/lib/form-validation';
import { openDaumPostcode, preloadDaumPostcodeScript } from '@/lib/daum-postcode';
import { SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from '@/lib/constants';
import type { BankAccount } from '@/lib/bank-account';
import { isCardPaymentAvailable, requestCardPayment } from '@/lib/toss-payments';
import { DepositInfo } from '@/components/deposit-info';
import { PurchaseProtectionNotice } from '@/components/purchase-protection-notice';
import { FieldErrorText } from '@/components/field-error-text';
import { AvailableCoupons } from '@/components/available-coupons';

type PaymentMethod = 'BANK_TRANSFER' | 'CARD';

export default function GuestOrderPage(): JSX.Element {
  const items = useCartStore((state) => state.items);
  const clearCart = useCartStore((state) => state.clear);

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [zonecode, setZonecode] = useState('');
  const [baseAddress, setBaseAddress] = useState('');
  const [detailAddress, setDetailAddress] = useState('');
  const [deliveryMessage, setDeliveryMessage] = useState('');
  const [depositorName, setDepositorName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);
  const [fieldError, setFieldError] = useState<FieldError<OrderFormField> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    orderNumber: string;
    totalAmount: number;
    bankAccount: BankAccount | null;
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

  const handleAddressSearch = async (): Promise<void> => {
    try {
      const result = await openDaumPostcode();
      setZonecode(result.zonecode);
      setBaseAddress(result.address);
      setFieldError((current) => (current?.field === 'address' ? null : current));
    } catch (err) {
      setError(getErrorMessage(err, '주소 검색 서비스를 불러오지 못했습니다.'));
    }
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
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
        setError(validationError.message);
      } else {
        setFieldError(validationError);
      }
      return;
    }
    setFieldError(null);
    setError(null);
    setIsSubmitting(true);
    try {
      const shippingAddress = buildShippingAddress(zonecode, baseAddress, detailAddress);
      const { data: order } = await apiClient.post('/api/orders/guest', {
        items: items.map((item) => ({
          productId: item.productId,
          productOptionId: item.productOptionId,
          quantity: item.quantity,
        })),
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim(),
        recipientEmail: recipientEmail.trim() ? normalizeEmail(recipientEmail) : undefined,
        shippingAddress,
        deliveryMessage: deliveryMessage.trim() || undefined,
        couponCode: appliedCoupon?.code,
        agreedToRefundPolicy: agreedToPolicy,
      });
      const { data: payment } = await apiClient.post(
        '/api/payments/guest',
        paymentMethod === 'CARD'
          ? { orderNumber: order.orderNumber, recipientPhone: recipientPhone.trim(), method: 'CARD' }
          : {
              orderNumber: order.orderNumber,
              recipientPhone: recipientPhone.trim(),
              depositorName: depositorName.trim(),
            },
      );
      clearCart();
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
          setError(
            `${getErrorMessage(err, '카드 결제창을 여는 데 실패했습니다.')} 주문번호 ${order.orderNumber}로 잠시 후 다시 시도해주세요.`,
          );
        }
        return;
      }

      setCompletedOrder({
        orderNumber: order.orderNumber,
        totalAmount: Number(order.totalAmount),
        bankAccount: payment.bankAccount ?? null,
      });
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
      setError(
        isStaleCartItem
          ? `${errorMessage} 장바구니에 담긴 상품 정보가 최신이 아닐 수 있어요. 문제가 계속되면 장바구니를 비우고 다시 담아주세요.`
          : isCouponConflict
            ? `${errorMessage} 다른 주문과 겹쳐 쿠폰이 먼저 소진됐을 수 있어요. 쿠폰 적용이 해제되었으니 다시 시도해주세요.`
            : errorMessage,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (completedOrder) {
    return (
      <div className="pt-6 text-center">
        <p className="eyebrow">주문 완료</p>
        <h1 className="page-title mt-1">주문이 접수되었어요</h1>
        <p className="caption mt-2">아래 주문번호로 주문 상태를 조회할 수 있어요. 꼭 저장해주세요.</p>
        <p className="tabular my-6 rounded-xl bg-gray-50 py-5 text-2xl font-extrabold tracking-wide">
          {completedOrder.orderNumber}
        </p>
        <div className="mb-6">
          <DepositInfo
            bankAccount={completedOrder.bankAccount}
            amount={completedOrder.totalAmount}
          />
        </div>
        <div className="mb-6 rounded-xl bg-brand-50 p-5 text-left text-sm">
          <p className="mb-1 font-bold text-brand-800">회원가입하고 더 편하게 쇼핑하세요</p>
          <p className="mb-3 text-[13px] text-gray-600">
            주문내역이 자동으로 저장되고, 재입고 알림·찜하기·리뷰 재작성도 훨씬 편해져요. 지금
            가입하면 방금 주문도 계정에 연결할 수 있어요.
          </p>
          <Link
            href="/login?mode=register"
            className="btn btn-primary btn-sm"
          >
            회원가입하기
          </Link>
        </div>
        <Link href="/guest-order-lookup" className="link">
          주문 조회하러 가기
        </Link>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <p className="text-lg font-bold">장바구니가 비어 있어요</p>
        <p className="caption mt-1">마음에 드는 농산물을 담아보세요.</p>
        <Link href="/" className="btn btn-primary mt-6">
          상품 보러 가기
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title">비회원 주문</h1>
      <p className="caption mt-1.5">
        주문번호로 언제든 주문 상태를 조회할 수 있어요.{' '}
        <Link href="/login?mode=register" className="link">
          회원가입하고 주문하기
        </Link>
      </p>

      <section className="mt-7">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">
            주문 상품 <span className="text-brand-600">{items.length}</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('장바구니를 비우시겠습니까?')) {
                clearCart();
              }
            }}
            className="btn-ghost"
          >
            전체 삭제
          </button>
        </div>
        <ul className="flex flex-col divide-y divide-gray-100 rounded-xl bg-gray-50 px-4">
          {items.map((item) => (
            <li
              key={`${item.productId}:${item.productOptionId ?? ''}`}
              className="flex items-center justify-between gap-3 py-3.5 text-[15px]"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{item.name}</span>
                <span className="caption">
                  {item.optionName ? `${item.optionName} · ` : ''}
                  {item.quantity}개
                </span>
              </span>
              <span className="price tabular shrink-0">
                {(item.price * item.quantity).toLocaleString()}원
              </span>
            </li>
          ))}
        </ul>
        {remainingForFreeShipping > 0 && (
          <p className="mt-2 text-[13px] font-semibold text-brand-600">
            {remainingForFreeShipping.toLocaleString()}원 더 담으면 무료배송이에요
          </p>
        )}
      </section>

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
      <form onSubmit={handleSubmit} onChange={() => setFieldError(null)} className="mt-8">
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
          <input
            type="email"
            placeholder="이메일 (선택) · 주문 확인 메일을 보내드려요"
            value={recipientEmail}
            onChange={(event) => setRecipientEmail(event.target.value)}
            autoComplete="email"
            className="field"
          />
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

        <button type="submit" disabled={isSubmitting} className="btn btn-lg btn-primary mt-6 w-full">
          {isSubmitting
            ? '처리 중...'
            : `${total.toLocaleString()}원 ${paymentMethod === 'CARD' ? '카드로 결제하기' : '주문하기'}`}
        </button>
        {error && <p className="error-text mt-3 text-center">{error}</p>}
      </form>
    </div>
  );
}
