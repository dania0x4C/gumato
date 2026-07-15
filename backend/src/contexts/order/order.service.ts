import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Order } from './domain/order.entity';
import { OrderItem } from './domain/order-item.entity';
import { OrderStatus } from './domain/order-status.enum';
import { Product } from '../product/domain/product.entity';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly dataSource: DataSource,
  ) {}

  async createOrder(userId: string, dto: CreateOrderDto): Promise<Order> {
    return this.dataSource.transaction(async (manager) => {
      const productIds = dto.items.map((item) => item.productId);
      const products = await manager.find(Product, { where: { id: In(productIds) } });

      const items: OrderItem[] = [];
      let totalAmount = 0;

      for (const requested of dto.items) {
        const product = products.find((candidate) => candidate.id === requested.productId);
        if (!product) {
          throw new NotFoundException(`상품을 찾을 수 없습니다: ${requested.productId}`);
        }
        if (product.stock < requested.quantity) {
          throw new BadRequestException(`재고가 부족합니다: ${product.name}`);
        }

        product.stock -= requested.quantity;
        await manager.save(Product, product);

        const item = manager.create(OrderItem, {
          product,
          productName: product.name,
          unitPrice: product.price,
          quantity: requested.quantity,
        });
        items.push(item);
        totalAmount += Number(product.price) * requested.quantity;
      }

      const order = manager.create(Order, {
        user: { id: userId } as never,
        status: OrderStatus.PENDING_PAYMENT,
        totalAmount,
        recipientName: dto.recipientName,
        recipientPhone: dto.recipientPhone,
        shippingAddress: dto.shippingAddress,
        items,
      });

      return manager.save(Order, order);
    });
  }

  async findAllForUser(userId: string): Promise<Order[]> {
    return this.orderRepository.find({
      where: { user: { id: userId } },
      order: { createdAt: 'DESC' },
    });
  }

  async findByIdForUser(userId: string, orderId: string): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { id: orderId, user: { id: userId } },
    });
    if (!order) {
      throw new NotFoundException('주문을 찾을 수 없습니다.');
    }
    return order;
  }

  async findAllForAdmin(): Promise<Order[]> {
    return this.orderRepository.find({ order: { createdAt: 'DESC' } });
  }

  async findByIdOrFail(orderId: string): Promise<Order> {
    const order = await this.orderRepository.findOne({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('주문을 찾을 수 없습니다.');
    }
    return order;
  }

  async updateStatus(orderId: string, status: OrderStatus): Promise<Order> {
    const order = await this.findByIdOrFail(orderId);
    order.status = status;
    return this.orderRepository.save(order);
  }
}
