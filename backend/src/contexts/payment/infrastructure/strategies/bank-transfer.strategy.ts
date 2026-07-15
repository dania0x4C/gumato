import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InitiatePaymentPayload, PaymentStrategy } from '../../domain/payment-strategy.interface';
import { Payment } from '../../domain/payment.entity';
import { PaymentMethod } from '../../domain/payment-method.enum';
import { PaymentStatus } from '../../domain/payment-status.enum';
import { Order } from '../../../order/domain/order.entity';
import { OrderStatus } from '../../../order/domain/order-status.enum';
import { OrderService } from '../../../order/order.service';

@Injectable()
export class BankTransferStrategy implements PaymentStrategy {
  readonly method = PaymentMethod.BANK_TRANSFER;

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly orderService: OrderService,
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
    payment.status = PaymentStatus.CONFIRMED;
    payment.confirmedAt = new Date();
    const confirmed = await this.paymentRepository.save(payment);
    await this.orderService.updateStatus(payment.order.id, OrderStatus.PAID);
    return confirmed;
  }
}
