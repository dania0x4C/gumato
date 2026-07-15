import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../domain/payment.entity';
import { PaymentMethod } from '../domain/payment-method.enum';
import { OrderStatus } from '../../order/domain/order-status.enum';
import { OrderService } from '../../order/order.service';
import { PAYMENT_STRATEGIES, PaymentStrategy } from '../domain/payment-strategy.interface';
import { InitiatePaymentDto } from '../dto/initiate-payment.dto';

@Injectable()
export class PaymentService {
  constructor(
    @Inject(PAYMENT_STRATEGIES)
    private readonly strategies: PaymentStrategy[],
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly orderService: OrderService,
  ) {}

  async initiate(userId: string, dto: InitiatePaymentDto): Promise<Payment> {
    const order = await this.orderService.findByIdForUser(userId, dto.orderId);
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('결제 대기 상태의 주문이 아닙니다.');
    }

    const strategy = this.resolveStrategy(PaymentMethod.BANK_TRANSFER);
    return strategy.initiate(order, { depositorName: dto.depositorName });
  }

  async confirm(paymentId: string): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({ where: { id: paymentId } });
    if (!payment) {
      throw new NotFoundException('결제 정보를 찾을 수 없습니다.');
    }

    const strategy = this.resolveStrategy(payment.method);
    return strategy.confirm(payment);
  }

  async findAllForAdmin(): Promise<Payment[]> {
    return this.paymentRepository.find({ order: { createdAt: 'DESC' } });
  }

  private resolveStrategy(method: PaymentMethod): PaymentStrategy {
    const strategy = this.strategies.find((candidate) => candidate.method === method);
    if (!strategy) {
      throw new BadRequestException(`지원하지 않는 결제 수단입니다: ${method}`);
    }
    return strategy;
  }
}
