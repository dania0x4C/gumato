import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { PaymentService } from './payment.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentStateService } from './payment-state.service';
import { PaymentRefundService } from './payment-refund.service';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { PaymentStatus } from '../domain/payment-status.enum';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import {
  TossApiError,
  TossPaymentsClient,
  TossUnknownResultError,
} from '../infrastructure/toss/toss-payments.client';
import { CancellationReasonCategory } from '../../../core/enums/cancellation-reason-category.enum';

describe('PaymentService', () => {
  const buildOrder = (
    status = OrderStatus.PENDING_PAYMENT,
    overrides: Record<string, unknown> = {},
  ) =>
    ({
      id: 'order-1',
      orderNumber: 'G20261127-ABC',
      status,
      totalAmount: 10000,
      recipientName: '홍길동',
      recipientPhone: '010-1234-5678',
      recipientEmail: null,
      user: { email: 'customer@example.com' },
      items: [{ productName: '사과' }, { productName: '배' }],
      shippedAt: null,
      ...overrides,
    }) as never;

  const buildPayment = (overrides: Partial<Payment> = {}): Payment =>
    ({
      id: 'payment-1',
      order: buildOrder(),
      method: PaymentMethod.CARD,
      status: PaymentStatus.PENDING,
      amount: 10000,
      refundedAmount: 0,
      providerOrderId: 'toss-order-1',
      providerPaymentKey: null,
      providerStatus: null,
      refundRequestedAt: null,
      ...overrides,
    }) as Payment;

  let config: Record<string, unknown>;
  let paymentRepository: {
    findOne: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  let orderService: jest.Mocked<
    Pick<OrderService, 'findByIdForUser' | 'findByOrderNumberForGuest' | 'setPaymentDueAt'>
  >;
  let tossClient: jest.Mocked<Pick<TossPaymentsClient, 'isConfigured' | 'confirm' | 'getPayment'>>;
  let reconcileService: jest.Mocked<
    Pick<PaymentReconcileService, 'syncFromToss' | 'applyAndHandle'>
  >;
  let refundService: jest.Mocked<Pick<PaymentRefundService, 'refund'>>;
  let service: PaymentService;

  beforeEach(() => {
    config = {
      'payment.bankTransferEnabled': false,
      'payment.cardPaymentHoldMinutes': 30,
      'payment.virtualAccountValidHours': 24,
      'order.paymentDueHours': 24,
    };
    paymentRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'payment-1', ...value })),
      create: jest.fn().mockImplementation((value) => value),
      update: jest.fn().mockResolvedValue(undefined),
    };
    orderService = {
      findByIdForUser: jest.fn().mockResolvedValue(buildOrder()),
      findByOrderNumberForGuest: jest.fn().mockResolvedValue(buildOrder()),
      setPaymentDueAt: jest.fn().mockResolvedValue(undefined),
    };
    tossClient = {
      isConfigured: jest.fn().mockReturnValue(true),
      confirm: jest.fn(),
      getPayment: jest.fn(),
    };
    reconcileService = {
      syncFromToss: jest
        .fn()
        .mockImplementation((p) => Promise.resolve({ payment: p, outcome: 'NOOP' })),
      applyAndHandle: jest.fn(),
    };
    refundService = {
      refund: jest.fn().mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.REFUNDED }),
        status: 'DONE',
      }),
    };
    service = new PaymentService(
      paymentRepository as unknown as Repository<Payment>,
      {} as DataSource,
      orderService as unknown as OrderService,
      { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditLogService,
      {
        get: jest.fn().mockImplementation((key: string) => config[key]),
      } as unknown as ConfigService,
      tossClient as unknown as TossPaymentsClient,
      {} as PaymentStateService,
      reconcileService as unknown as PaymentReconcileService,
      refundService as unknown as PaymentRefundService,
    );
  });

  describe('initiate', () => {
    it('결제창에 넘길 값(주문 ID·금액·주문명·숫자만 남긴 연락처)을 서버가 정해 돌려준다', async () => {
      const { payment, checkout } = await service.initiate(
        'user-1',
        'order-1',
        PaymentMethod.CARD,
        undefined,
      );

      expect(payment.providerOrderId).toEqual(expect.any(String));
      expect(checkout).toEqual(
        expect.objectContaining({
          orderId: payment.providerOrderId,
          amount: 10000,
          orderName: '사과 외 1건',
          customerMobilePhone: '01012345678',
          customerEmail: 'customer@example.com',
          virtualAccountValidHours: 24,
        }),
      );
      // 카드 결제창을 연 동안만 재고를 붙잡습니다.
      expect(orderService.setPaymentDueAt).toHaveBeenCalledWith('order-1', expect.any(Date));
    });

    it('다시 결제(재시도/결제수단 변경)하면 기존 행을 재사용하되 토스 주문 ID는 새로 발급한다', async () => {
      paymentRepository.findOne.mockResolvedValue(buildPayment({ providerOrderId: 'old-attempt' }));

      const { payment } = await service.initiate(
        'user-1',
        'order-1',
        PaymentMethod.VIRTUAL_ACCOUNT,
        undefined,
      );

      expect(payment.id).toBe('payment-1');
      expect(payment.method).toBe(PaymentMethod.VIRTUAL_ACCOUNT);
      expect(payment.providerOrderId).not.toBe('old-attempt');
    });

    it('이전 시도가 토스에서 이미 승인돼 있으면 새 결제를 시작하지 않는다', async () => {
      paymentRepository.findOne.mockResolvedValue(buildPayment({ providerPaymentKey: 'pk-1' }));
      reconcileService.syncFromToss.mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.CONFIRMED }),
        outcome: 'PAID',
      });

      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.CARD, undefined),
      ).rejects.toThrow('이미 결제가 완료된 주문입니다.');
    });

    it('가상계좌가 이미 발급된 주문은 카드로 바꿀 수 없다(같은 가상계좌 요청은 기존 계좌를 그대로 돌려줌)', async () => {
      const issued = buildPayment({
        method: PaymentMethod.VIRTUAL_ACCOUNT,
        providerStatus: 'WAITING_FOR_DEPOSIT',
      });
      paymentRepository.findOne.mockResolvedValue(issued);

      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.CARD, undefined),
      ).rejects.toThrow('이미 가상계좌가 발급된 주문입니다');
      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.VIRTUAL_ACCOUNT, undefined),
      ).resolves.toEqual({ payment: issued });
    });

    it('수동 무통장입금은 설정으로 켜지 않으면 거부한다', async () => {
      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.BANK_TRANSFER, '홍길동'),
      ).rejects.toThrow('무통장입금은 더 이상 지원하지 않습니다');
    });

    it('토스 키가 없으면 온라인 결제를 시작하지 않는다', async () => {
      tossClient.isConfigured.mockReturnValue(false);

      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.CARD, undefined),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('결제 대기 상태가 아닌 주문은 결제를 시작할 수 없다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder(OrderStatus.CANCELED));

      await expect(
        service.initiate('user-1', 'order-1', PaymentMethod.CARD, undefined),
      ).rejects.toThrow('결제 대기 상태의 주문이 아닙니다.');
    });
  });

  describe('confirmTossPayment', () => {
    const tossDone = {
      paymentKey: 'pk-1',
      orderId: 'toss-order-1',
      status: 'DONE',
      totalAmount: 10000,
      balanceAmount: 10000,
    };

    beforeEach(() => {
      paymentRepository.findOne.mockResolvedValue(buildPayment());
      reconcileService.applyAndHandle.mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.CONFIRMED }),
        outcome: 'PAID',
      });
    });

    it('금액이 주문 금액과 다르면(주소창 조작) 토스를 호출하지 않는다', async () => {
      await expect(service.confirmTossPayment('toss-order-1', 'pk-1', 100)).rejects.toThrow(
        '결제 금액이 일치하지 않습니다.',
      );
      expect(tossClient.confirm).not.toHaveBeenCalled();
    });

    it('결제창에 있는 사이 주문이 취소됐으면 승인하지 않는다(돈이 빠져나가기 전에 멈춤)', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ order: buildOrder(OrderStatus.CANCELED) }),
      );

      await expect(service.confirmTossPayment('toss-order-1', 'pk-1', 10000)).rejects.toThrow(
        '주문이 취소되어',
      );
      expect(tossClient.confirm).not.toHaveBeenCalled();
    });

    it('승인 전에 paymentKey를 저장하고, 멱등키를 붙여 승인한 뒤 결과를 상태 동기화에 넘긴다', async () => {
      tossClient.confirm.mockResolvedValue(tossDone as never);

      await service.confirmTossPayment('toss-order-1', 'pk-1', 10000);

      expect(paymentRepository.update).toHaveBeenCalledWith('payment-1', {
        providerPaymentKey: 'pk-1',
      });
      expect(tossClient.confirm).toHaveBeenCalledWith(
        'pk-1',
        'toss-order-1',
        10000,
        'confirm-toss-order-1',
      );
      expect(reconcileService.applyAndHandle).toHaveBeenCalledWith('payment-1', tossDone);
    });

    it('이미 반영된 승인을 다시 요청하면(새로고침) 토스를 다시 부르지 않고 그대로 돌려준다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED, providerPaymentKey: 'pk-1' }),
      );

      const result = await service.confirmTossPayment('toss-order-1', 'pk-1', 10000);

      expect(result.status).toBe(PaymentStatus.CONFIRMED);
      expect(tossClient.confirm).not.toHaveBeenCalled();
    });

    it('승인 응답이 없으면 실패로 단정하지 않고 결제 조회로 확인한다', async () => {
      tossClient.confirm.mockRejectedValue(new TossUnknownResultError('timeout'));
      tossClient.getPayment.mockResolvedValue(tossDone as never);

      await service.confirmTossPayment('toss-order-1', 'pk-1', 10000);

      expect(tossClient.getPayment).toHaveBeenCalledWith('pk-1');
      expect(reconcileService.applyAndHandle).toHaveBeenCalled();
    });

    it('이미 처리된 결제(ALREADY_PROCESSED_PAYMENT)면 조회 결과로 반영한다', async () => {
      tossClient.confirm.mockRejectedValue(
        new TossApiError('ALREADY_PROCESSED_PAYMENT', '이미 처리', 400),
      );
      tossClient.getPayment.mockResolvedValue(tossDone as never);

      await service.confirmTossPayment('toss-order-1', 'pk-1', 10000);

      expect(reconcileService.applyAndHandle).toHaveBeenCalledWith('payment-1', tossDone);
    });

    it('토스가 승인을 거절하면 그 메시지로 실패한다', async () => {
      tossClient.confirm.mockRejectedValue(
        new TossApiError('REJECT_CARD_COMPANY', '카드사 거절', 400),
      );

      await expect(service.confirmTossPayment('toss-order-1', 'pk-1', 10000)).rejects.toThrow(
        '카드사 거절',
      );
      expect(reconcileService.applyAndHandle).not.toHaveBeenCalled();
    });

    it('승인됐지만 그 사이 주문이 취소돼 자동 결제취소된 경우 고객에게 알린다', async () => {
      tossClient.confirm.mockResolvedValue(tossDone as never);
      reconcileService.applyAndHandle.mockResolvedValue({
        payment: buildPayment({ status: PaymentStatus.REFUNDED }),
        outcome: 'CAPTURED_AFTER_CANCEL',
      });

      await expect(service.confirmTossPayment('toss-order-1', 'pk-1', 10000)).rejects.toThrow(
        '결제를 자동으로 취소했습니다',
      );
    });
  });

  describe('requestRefund', () => {
    const shippedOrder = buildOrder(OrderStatus.SHIPPED, { shippedAt: new Date() });

    beforeEach(() => {
      orderService.findByIdForUser.mockResolvedValue(shippedOrder);
    });

    it('가상계좌 결제는 환불계좌와 함께 요청해야 한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT, status: PaymentStatus.CONFIRMED }),
      );

      await expect(
        service.requestRefundForUser('user-1', 'order-1', {
          reason: '파손되어 왔어요',
          reasonCategory: CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        }),
      ).rejects.toThrow('환불받을 계좌');
    });

    it('요청 시 받은 환불계좌를 승인 전까지 보관하고 이전 반려 기록은 지운다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({
          method: PaymentMethod.VIRTUAL_ACCOUNT,
          status: PaymentStatus.CONFIRMED,
          refundRequestRejectedAt: new Date(),
        }),
      );

      const saved = await service.requestRefundForUser('user-1', 'order-1', {
        reason: '파손되어 왔어요',
        reasonCategory: CancellationReasonCategory.DAMAGED_OR_DEFECTIVE,
        refundAccount: { bankCode: '88', accountNumber: '110123456789', holderName: '홍길동' },
      });

      expect(saved.refundRequestBankCode).toBe('88');
      expect(saved.refundRequestAccountNumber).toBe('110123456789');
      expect(saved.refundRequestRejectedAt).toBeNull();
    });

    it('발송 후에는 파손/오배송 사유만 허용한다', async () => {
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED }),
      );

      await expect(
        service.requestRefundForUser('user-1', 'order-1', {
          reason: '마음이 바뀜',
          reasonCategory: CancellationReasonCategory.CUSTOMER_CHANGE_OF_MIND,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('면세 금액(taxFreeAmount)', () => {
    it('설정이 켜져 있으면 결제창 값에 결제 금액 전체를 면세 금액으로 넣는다', async () => {
      config['payment.sendTaxFreeAmount'] = true;

      const { checkout } = await service.initiate(
        'user-1',
        'order-1',
        PaymentMethod.CARD,
        undefined,
      );

      expect(checkout?.taxFreeAmount).toBe(10000);
    });

    it('기본값(면세 상점 계약)에서는 보내지 않는다', async () => {
      const { checkout } = await service.initiate(
        'user-1',
        'order-1',
        PaymentMethod.CARD,
        undefined,
      );

      expect(checkout?.taxFreeAmount).toBeUndefined();
    });
  });

  describe('submitRefundAccount(취소된 주문에 들어온 입금)', () => {
    it('취소된 주문에 돈이 들어온 경우 고객이 입력한 계좌로 바로 환불한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder(OrderStatus.CANCELED));
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ method: PaymentMethod.VIRTUAL_ACCOUNT, status: PaymentStatus.CONFIRMED }),
      );
      const account = { bankCode: '88', accountNumber: '110123456789', holderName: '홍길동' };

      await service.submitRefundAccountForUser('user-1', 'order-1', account);

      expect(refundService.refund).toHaveBeenCalledWith(
        'payment-1',
        expect.objectContaining({ refundReceiveAccount: account, actorEmail: 'customer' }),
      );
    });

    it('진행 중인 주문이나 돈이 안 들어온 결제는 거부한다', async () => {
      orderService.findByIdForUser.mockResolvedValue(buildOrder(OrderStatus.PAID));
      paymentRepository.findOne.mockResolvedValue(
        buildPayment({ status: PaymentStatus.CONFIRMED }),
      );

      await expect(
        service.submitRefundAccountForUser('user-1', 'order-1', {
          bankCode: '88',
          accountNumber: '110123456789',
          holderName: '홍길동',
        }),
      ).rejects.toThrow('환불할 입금 내역이 없는 주문입니다.');
      expect(refundService.refund).not.toHaveBeenCalled();
    });
  });
});
