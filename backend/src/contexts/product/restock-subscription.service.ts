import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { RestockSubscription } from './domain/restock-subscription.entity';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { KOREAN_PHONE_PATTERN } from '../../core/validators/korean-phone.pattern';
import { EMAIL_SERVICE, EmailService } from '../../core/email/email.interface';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from '../../core/notification/notification.interface';
import * as Sentry from '@sentry/nestjs';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class RestockSubscriptionService {
  constructor(
    @InjectRepository(RestockSubscription)
    private readonly repository: Repository<RestockSubscription>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductOption)
    private readonly productOptionRepository: Repository<ProductOption>,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  async subscribe(
    productId: string,
    productOptionId: string | undefined,
    contact: string,
  ): Promise<void> {
    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product || !product.isActive) {
      throw new NotFoundException('상품을 찾을 수 없습니다.');
    }

    let option: ProductOption | null = null;
    if (productOptionId) {
      option = await this.productOptionRepository.findOne({
        where: { id: productOptionId, product: { id: productId } },
      });
      if (!option) {
        throw new NotFoundException('상품 옵션을 찾을 수 없습니다.');
      }
    }

    const stock = option ? option.stock : product.stock;
    if (stock > 0) {
      throw new BadRequestException('이미 구매 가능한 상품입니다.');
    }

    const trimmed = contact.trim();
    const isEmail = EMAIL_PATTERN.test(trimmed);
    const isPhone = KOREAN_PHONE_PATTERN.test(trimmed);
    if (!isEmail && !isPhone) {
      throw new BadRequestException('올바른 이메일 또는 전화번호 형식이 아닙니다.');
    }

    const existing = await this.repository.findOne({
      where: {
        product: { id: productId },
        productOption: option ? { id: option.id } : IsNull(),
        ...(isEmail ? { email: trimmed } : { phone: trimmed }),
        notified: false,
      },
    });
    if (existing) {
      return;
    }

    await this.repository.save(
      this.repository.create({
        product,
        productOption: option,
        email: isEmail ? trimmed : null,
        phone: isPhone ? trimmed : null,
        notified: false,
      }),
    );
  }

  // 관리자가 재고를 0에서 1 이상으로 바꿨을 때 ProductService가 호출합니다.
  async notifySubscribers(productId: string, productOptionId: string | null): Promise<void> {
    const subscriptions = await this.repository.find({
      where: {
        product: { id: productId },
        productOption: productOptionId ? { id: productOptionId } : IsNull(),
        notified: false,
      },
    });
    if (subscriptions.length === 0) {
      return;
    }

    for (const subscription of subscriptions) {
      const label = subscription.productOption
        ? `${subscription.product.name} (${subscription.productOption.name})`
        : subscription.product.name;
      const message = `[Gumato] "${label}" 상품이 재입고되었습니다!`;

      if (subscription.email) {
        void this.emailService
          .send(subscription.email, '[Gumato] 재입고 알림', message)
          .catch((error) => Sentry.captureException(error));
      }
      if (subscription.phone) {
        void this.notificationService
          .send(subscription.phone, message)
          .catch((error) => Sentry.captureException(error));
      }
    }

    await this.repository.save(
      subscriptions.map((subscription) => ({ ...subscription, notified: true })),
    );
  }
}
