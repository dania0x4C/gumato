import { createHmac } from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  let config: Record<string, unknown>;

  beforeEach(() => {
    config = {};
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
      {
        get: jest.fn().mockImplementation((key: string) => config[key]),
      } as unknown as ConfigService,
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

  it('처리가 응답 시간을 넘기면 먼저 응답하고(재전송 방지) 처리는 이어간다', async () => {
    let finish: () => void = () => undefined;
    reconcileService.applyAndHandle.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );

    await expect(
      service.handleWithinBudget({ data: { orderId: 'toss-order-1', paymentKey: 'pk-1' } }, 10),
    ).resolves.toBeUndefined();
    finish();
  });

  it('응답 시간 안에 실패하면 오류를 그대로 던져 토스가 재전송하게 한다', async () => {
    tossClient.getPayment.mockRejectedValue(new Error('db down'));

    await expect(
      service.handleWithinBudget({ data: { orderId: 'toss-order-1', paymentKey: 'pk-1' } }, 1000),
    ).rejects.toThrow('db down');
  });

  describe('서명 검증(웹훅 보안 키 설정 시)', () => {
    const body = '{"eventType":"PAYMENT_STATUS_CHANGED"}';
    const sign = (key: string, time: string) =>
      `v1:${createHmac('sha256', key).update(`${body}:${time}`).digest('base64')}`;

    it('보안 키를 설정하지 않으면 검증하지 않는다', () => {
      expect(() => service.verifySignature(Buffer.from(body), {})).not.toThrow();
    });

    it('올바른 서명은 통과하고, 틀리거나 없는 서명은 거부한다', () => {
      config['payment.webhookSecurityKey'] = 'security-key';
      const time = new Date().toISOString();

      expect(() =>
        service.verifySignature(Buffer.from(body), {
          'tosspayments-webhook-signature': `v1:AAAA,${sign('security-key', time)}`,
          'tosspayments-webhook-transmission-time': time,
        }),
      ).not.toThrow();
      expect(() =>
        service.verifySignature(Buffer.from(body), {
          'tosspayments-webhook-signature': sign('other-key', time),
          'tosspayments-webhook-transmission-time': time,
        }),
      ).toThrow(UnauthorizedException);
      expect(() => service.verifySignature(Buffer.from(body), {})).toThrow(UnauthorizedException);
    });

    it('전송 시각이 5분 넘게 차이나면(재전송 공격) 거부한다', () => {
      config['payment.webhookSecurityKey'] = 'security-key';
      const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();

      expect(() =>
        service.verifySignature(Buffer.from(body), {
          'tosspayments-webhook-signature': sign('security-key', old),
          'tosspayments-webhook-transmission-time': old,
        }),
      ).toThrow(UnauthorizedException);
    });
  });
});
