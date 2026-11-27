import { Repository } from 'typeorm';
import { TossWebhookService } from './toss-webhook.service';
import { PaymentReconcileService } from './payment-reconcile.service';
import { Payment } from '../domain/payment.entity';
import { TossPaymentsClient } from '../infrastructure/toss/toss-payments.client';

describe('TossWebhookService', () => {
  let found: Partial<Payment> | null;
  let tossClient: { getPayment: jest.Mock; getPaymentByOrderId: jest.Mock };
  let reconcileService: { applyAndHandle: jest.Mock };
  let service: TossWebhookService;

  beforeEach(() => {
    found = { id: 'payment-1', providerPaymentKey: 'pk-1', providerSecret: 'secret-1' };
    const paymentRepository = {
      createQueryBuilder: jest.fn().mockImplementation(() => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockImplementation(() => Promise.resolve(found)),
      })),
    };
    tossClient = {
      getPayment: jest.fn().mockResolvedValue({ status: 'DONE' }),
      getPaymentByOrderId: jest.fn().mockResolvedValue({ status: 'DONE' }),
    };
    reconcileService = { applyAndHandle: jest.fn().mockResolvedValue(undefined) };
    service = new TossWebhookService(
      paymentRepository as unknown as Repository<Payment>,
      tossClient as unknown as TossPaymentsClient,
      reconcileService as unknown as PaymentReconcileService,
    );
  });

  it('본문의 상태를 믿지 않고, 토스 조회 API로 받은 상태만 반영한다', async () => {
    await service.handle({
      eventType: 'PAYMENT_STATUS_CHANGED',
      data: { orderId: 'toss-order-1', paymentKey: 'pk-1', status: 'CANCELED', secret: 'secret-1' },
    });

    expect(tossClient.getPayment).toHaveBeenCalledWith('pk-1');
    expect(reconcileService.applyAndHandle).toHaveBeenCalledWith('payment-1', { status: 'DONE' });
  });

  it('가상계좌 입금 콜백(DEPOSIT_CALLBACK)은 저장해둔 secret과 다르면 조회 없이 무시한다', async () => {
    await service.handle({ orderId: 'toss-order-1', secret: 'forged', status: 'DONE' });

    expect(tossClient.getPayment).not.toHaveBeenCalled();
    expect(reconcileService.applyAndHandle).not.toHaveBeenCalled();
  });

  it('secret이 맞는 입금 콜백은 저장된 paymentKey로 조회해 반영한다', async () => {
    await service.handle({ orderId: 'toss-order-1', secret: 'secret-1', status: 'DONE' });

    expect(tossClient.getPayment).toHaveBeenCalledWith('pk-1');
    expect(reconcileService.applyAndHandle).toHaveBeenCalled();
  });

  it('모르는 주문의 웹훅은 무시한다(200으로 응답해 재전송을 멈춤)', async () => {
    found = null;

    await expect(service.handle({ data: { orderId: 'unknown' } })).resolves.toBeUndefined();
    expect(reconcileService.applyAndHandle).not.toHaveBeenCalled();
  });

  it('처리 중 오류는 그대로 던져(5xx) 토스가 재전송하게 한다', async () => {
    tossClient.getPayment.mockRejectedValue(new Error('network'));

    await expect(
      service.handle({ data: { orderId: 'toss-order-1', paymentKey: 'pk-1' } }),
    ).rejects.toThrow('network');
  });
});
