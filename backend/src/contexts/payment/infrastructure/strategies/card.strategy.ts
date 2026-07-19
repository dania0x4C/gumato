import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as Sentry from '@sentry/nestjs';
import {
  ConfirmContext,
  InitiatePaymentPayload,
  PaymentStrategy,
} from '../../domain/payment-strategy.interface';
import { Payment } from '../../domain/payment.entity';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { PaymentStatus } from '../../domain/payment-status.enum';
import { Order } from '../../../order/domain/order.entity';
import { OrderService } from '../../../order/order.service';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../../../core/notification/notification.interface';

const TOSS_API_BASE = 'https://api.tosspayments.com/v1/payments';

interface TossErrorBody {
  message?: string;
}

// 카드 결제는 토스페이먼츠 결제위젯으로 처리합니다. 카드번호는 위젯이 토스 서버로
// 직접 전달하므로 우리 서버는 카드 정보를 절대 다루지 않습니다(PCI-DSS 부담 없음).
@Injectable()
export class CardStrategy implements PaymentStrategy {
  readonly method = PaymentMethod.CARD;

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly orderService: OrderService,
    private readonly configService: ConfigService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  async initiate(order: Order, payload: InitiatePaymentPayload): Promise<Payment> {
    const payment = this.paymentRepository.create({
      order,
      method: this.method,
      status: PaymentStatus.PENDING,
      amount: order.totalAmount,
      // 카드 결제는 "입금자명" 개념이 없어, 주문자 이름을 그대로 저장해둡니다.
      depositorName: payload.depositorName,
      confirmedAt: null,
    });
    return this.paymentRepository.save(payment);
  }

  async confirm(payment: Payment, context?: ConfirmContext): Promise<Payment> {
    const secretKey = this.getSecretKeyOrFail();
    if (!context?.paymentKey) {
      throw new BadRequestException('결제 승인 정보가 누락되었습니다.');
    }
    // 프론트가 결제위젯에 넘긴 금액은 브라우저에서 조작될 수 있으므로, 토스 승인 API를
    // 호출하기 전에 우리 DB에 저장된 실제 주문 금액과 다시 한 번 비교합니다.
    if (context.amount !== undefined && Number(payment.amount) !== context.amount) {
      throw new BadRequestException('결제 금액이 일치하지 않습니다.');
    }

    const response = await fetch(`${TOSS_API_BASE}/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
      },
      body: JSON.stringify({
        paymentKey: context.paymentKey,
        orderId: payment.id,
        amount: Number(payment.amount),
      }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as TossErrorBody;
      throw new BadRequestException(body.message ?? '카드 결제 승인에 실패했습니다.');
    }

    // 결제 상태 변경과 주문 상태 변경(PENDING_PAYMENT -> PAID)을 하나의 트랜잭션으로 묶습니다.
    // 둘을 분리하면, 주문 전이가 실패했을 때 결제만 CONFIRMED로 남는 데이터 불일치가 생길 수 있습니다.
    const confirmed = await this.dataSource.transaction(async (manager) => {
      const lockedPayment = await manager
        .createQueryBuilder(Payment, 'payment')
        .leftJoinAndSelect('payment.order', 'order')
        .setLock('pessimistic_write')
        .where('payment.id = :id', { id: payment.id })
        .getOne();

      if (!lockedPayment || lockedPayment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException('이미 처리된 결제입니다.');
      }

      await this.orderService.markPaidWithinTransaction(manager, payment.order.id, 'system');

      lockedPayment.status = PaymentStatus.CONFIRMED;
      lockedPayment.confirmedAt = new Date();
      lockedPayment.providerPaymentKey = context.paymentKey ?? null;
      return manager.save(Payment, lockedPayment);
    });

    // 무통장입금은 입금확인 시 알림이 가지만, 카드 결제는 지금까지 결제 완료를 알리는
    // 채널이 전혀 없었습니다(고객이 직접 주문내역을 확인해야만 알 수 있었음).
    void this.notificationService
      .send(payment.order.recipientPhone, '[Gumato] 결제가 완료되어 상품 준비가 시작됩니다.')
      .catch((error) => Sentry.captureException(error));

    return confirmed;
  }

  // 카드 결제는 PG(토스)가 결제한 카드로 자동 환불하므로 계좌 정보가 필요 없습니다.
  async refund(payment: Payment, reason: string): Promise<Payment> {
    const secretKey = this.getSecretKeyOrFail();
    if (!payment.providerPaymentKey) {
      throw new BadRequestException('결제 취소에 필요한 정보가 없습니다.');
    }

    const response = await fetch(`${TOSS_API_BASE}/${payment.providerPaymentKey}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
      },
      body: JSON.stringify({ cancelReason: reason }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as TossErrorBody;
      throw new BadRequestException(body.message ?? '카드 결제 취소에 실패했습니다.');
    }

    const result = await this.paymentRepository.update(
      { id: payment.id, status: PaymentStatus.CONFIRMED },
      { status: PaymentStatus.REFUNDED, refundedAt: new Date(), refundReason: reason },
    );
    if (result.affected === 0) {
      throw new BadRequestException('이미 처리된 결제입니다.');
    }

    return {
      ...payment,
      status: PaymentStatus.REFUNDED,
      refundedAt: new Date(),
      refundReason: reason,
    };
  }

  private getSecretKeyOrFail(): string {
    const secretKey = this.configService.get<string>('payment.tossSecretKey');
    if (!secretKey) {
      throw new ServiceUnavailableException('카드 결제가 아직 설정되지 않았습니다.');
    }
    return secretKey;
  }
}
