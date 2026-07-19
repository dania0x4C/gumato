import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as Sentry from '@sentry/nestjs';
import { InitiatePaymentPayload, PaymentStrategy } from '../../domain/payment-strategy.interface';
import { Payment } from '../../domain/payment.entity';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { PaymentStatus } from '../../domain/payment-status.enum';
import { Order } from '../../../order/domain/order.entity';
import { OrderService } from '../../../order/order.service';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../../../core/notification/notification.interface';

@Injectable()
export class BankTransferStrategy implements PaymentStrategy {
  readonly method = PaymentMethod.BANK_TRANSFER;

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly orderService: OrderService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  async initiate(order: Order, payload: InitiatePaymentPayload): Promise<Payment> {
    const payment = this.paymentRepository.create({
      order,
      method: this.method,
      status: PaymentStatus.PENDING,
      amount: order.totalAmount,
      depositorName: payload.depositorName,
      confirmedAt: null,
    });
    return this.paymentRepository.save(payment);
  }

  async confirm(payment: Payment): Promise<Payment> {
    // 결제 상태 변경과 주문 상태 변경(PENDING_PAYMENT -> PAID)을 하나의 트랜잭션으로 묶습니다.
    // 둘을 분리하면, 주문 전이가 (이미 취소된 주문 등의 이유로) 실패했을 때
    // 결제만 CONFIRMED로 남아 "돈은 확인됐는데 주문은 취소된" 상태가 될 수 있습니다.
    const confirmed = await this.dataSource.transaction(async (manager) => {
      // eager:true는 QueryBuilder에는 적용되지 않으므로 order 관계를 명시적으로 조인합니다.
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
      return manager.save(Payment, lockedPayment);
    });

    void this.notificationService
      .send(payment.order.recipientPhone, `[Gumato] 입금이 확인되어 상품 준비가 시작됩니다.`)
      .catch((error) => Sentry.captureException(error));

    return confirmed;
  }

  // 무통장입금은 관리자가 실제로 계좌 이체를 완료한 뒤 이 상태를 기록하는 수동 확인용입니다.
  // PG를 거치지 않아 돈을 보낸 계좌를 시스템이 알 방법이 없으므로, 관리자가 입력한
  // 값을 그대로 기록해둡니다(나중에 "어디로 보냈는지" 확인할 수 있도록).
  async refund(payment: Payment, reason: string, refundAccount?: string): Promise<Payment> {
    const result = await this.paymentRepository.update(
      { id: payment.id, status: PaymentStatus.CONFIRMED },
      {
        status: PaymentStatus.REFUNDED,
        refundedAt: new Date(),
        refundReason: reason,
        refundAccount: refundAccount ?? null,
      },
    );
    if (result.affected === 0) {
      throw new BadRequestException('이미 처리된 결제입니다.');
    }
    return {
      ...payment,
      status: PaymentStatus.REFUNDED,
      refundedAt: new Date(),
      refundReason: reason,
      refundAccount: refundAccount ?? null,
    };
  }
}
