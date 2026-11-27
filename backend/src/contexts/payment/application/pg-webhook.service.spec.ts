import { Repository } from 'typeorm';
import { PgWebhookService } from './pg-webhook.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { PaymentAlertService } from './payment-alert.service';
import { Payment } from '../domain/payment.entity';
import { NicepayClient } from '../infrastructure/nicepay/nicepay.client';

describe('PgWebhookService', () => {
  let paymentRepository: { findOne: jest.Mock };
  let pgClient: { getPayment: jest.Mock; verifyTransactionSignature: jest.Mock };
  let reconcileService: { applyAndHandle: jest.Mock };
  let alertService: { notifyAdmins: jest.Mock };
  let service: PgWebhookService;

  beforeEach(() => {
    paymentRepository = { findOne: jest.fn().mockResolvedValue({ id: 'payment-1' }) };
    pgClient = {
      getPayment: jest.fn().mockResolvedValue({ transactionId: 'tid-1', status: 'DONE' }),
      verifyTransactionSignature: jest.fn().mockReturnValue(true),
    };
    reconcileService = { applyAndHandle: jest.fn().mockResolvedValue(undefined) };
    alertService = { notifyAdmins: jest.fn() };
    service = new PgWebhookService(
      paymentRepository as unknown as Repository<Payment>,
      pgClient as unknown as NicepayClient,
      reconcileService as unknown as PaymentReconcileService,
      alertService as unknown as PaymentAlertService,
    );
  });

  it('본문 상태를 믿지 않고 거래 조회 결과로 반영한다', async () => {
    await service.handle({ tid: 'tid-1', orderId: 'order-1', status: 'paid' });

    expect(paymentRepository.findOne).toHaveBeenCalledWith({
      where: { providerOrderId: 'order-1' },
    });
    expect(pgClient.getPayment).toHaveBeenCalledWith('tid-1');
    expect(reconcileService.applyAndHandle).toHaveBeenCalledWith('payment-1', {
      transactionId: 'tid-1',
      status: 'DONE',
    });
  });

  it('모르는 주문(관리자 화면 테스트 호출 등)은 조회 없이 넘긴다', async () => {
    paymentRepository.findOne.mockResolvedValue(null);

    await service.handle({ tid: 'tid-1', orderId: 'unknown' });

    expect(pgClient.getPayment).not.toHaveBeenCalled();
    expect(alertService.notifyAdmins).not.toHaveBeenCalled();
  });

  it('서명된 결제완료 알림인데 주문을 못 찾으면 관리자에게 알린다(돈은 들어왔는데 미반영)', async () => {
    paymentRepository.findOne.mockResolvedValue(null);

    await service.handle(
      { tid: 'tid-1', orderId: 'unknown', status: 'paid', amount: 18000, signature: 'sig' },
      true,
    );

    expect(alertService.notifyAdmins).toHaveBeenCalledWith(
      '주문을 찾을 수 없는 결제',
      expect.stringContaining('18,000원'),
    );
  });

  it('tid나 orderId가 없으면 무시한다', async () => {
    await service.handle({ orderId: 'order-1' });
    await service.handle({});

    expect(paymentRepository.findOne).not.toHaveBeenCalled();
  });

  it('서명이 틀려도 거절하지 않고(등록용 샘플·형식 차이 대비) 거래 조회로만 반영한다', async () => {
    pgClient.verifyTransactionSignature.mockReturnValue(false);

    expect(
      service.hasValidSignature({ tid: 'tid-1', amount: 1, ediDate: 'd', signature: 'bad' }),
    ).toBe(false);
    expect(service.hasValidSignature({ tid: 'tid-1' })).toBe(false);
    await service.handleWithinBudget({ tid: 'tid-1', orderId: 'order-1', signature: 'bad' });
    expect(pgClient.getPayment).toHaveBeenCalledWith('tid-1');
  });

  it('서명이 틀린 "주문 없는 결제완료"는 관리자에게 알리지 않는다(위조로 알림 폭탄 방지)', async () => {
    paymentRepository.findOne.mockResolvedValue(null);
    pgClient.verifyTransactionSignature.mockReturnValue(false);

    await service.handleWithinBudget({
      tid: 'tid-1',
      orderId: 'unknown',
      status: 'paid',
      amount: 18000,
      signature: 'forged',
    });

    expect(alertService.notifyAdmins).not.toHaveBeenCalled();
  });

  it('처리가 응답 시간을 넘기면 먼저 응답하고 처리는 이어간다', async () => {
    let finish: () => void = () => undefined;
    reconcileService.applyAndHandle.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );

    await expect(
      service.handleWithinBudget({ tid: 'tid-1', orderId: 'order-1' }, 20),
    ).resolves.toBeUndefined();
    finish();
  });

  it('응답 시간 안에 실패하면 오류를 그대로 던져 재전송을 받는다', async () => {
    pgClient.getPayment.mockRejectedValue(new Error('down'));

    await expect(service.handleWithinBudget({ tid: 'tid-1', orderId: 'order-1' })).rejects.toThrow(
      'down',
    );
  });
});
