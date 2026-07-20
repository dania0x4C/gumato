import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { In, IsNull, Not, Repository } from 'typeorm';
import { createHash, randomBytes } from 'crypto';
import { RestockSubscription } from './domain/restock-subscription.entity';
import { Product } from './domain/product.entity';
import { ProductOption } from './domain/product-option.entity';
import { WishlistItem } from '../wishlist/domain/wishlist-item.entity';
import { AdminRestockSubscriptionQueryDto } from './dto/admin-restock-subscription-query.dto';
import { AdminRestockSubscriptionStatus } from './dto/admin-restock-subscription-status.enum';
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
    @InjectRepository(WishlistItem)
    private readonly wishlistItemRepository: Repository<WishlistItem>,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
    private readonly configService: ConfigService,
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

    const rawToken = randomBytes(32).toString('hex');
    const existing = await this.repository.findOne({
      where: {
        product: { id: productId },
        productOption: option ? { id: option.id } : IsNull(),
        ...(isEmail ? { email: trimmed } : { phone: trimmed }),
        notified: false,
      },
    });
    if (existing) {
      if (existing.verifiedAt) {
        return;
      }
      // 아직 확인하지 않은 신청이 남아있는 경우: 본인이 재시도하는 것일 수도, 다른
      // 사람이 같은 연락처로 다시 시도하는 것일 수도 있어 인증 메시지를 다시 보냅니다.
      existing.verificationTokenHash = this.hashToken(rawToken);
      await this.repository.save(existing);
      await this.sendVerification(existing, rawToken);
      return;
    }

    const subscription = await this.repository.save(
      this.repository.create({
        product,
        productOption: option,
        email: isEmail ? trimmed : null,
        phone: isPhone ? trimmed : null,
        notified: false,
        verificationTokenHash: this.hashToken(rawToken),
        verifiedAt: null,
      }),
    );
    await this.sendVerification(subscription, rawToken);
  }

  // 이메일/전화번호를 입력하기만 하면 소유 여부 확인 없이 바로 구독되던 것을 막기
  // 위해, 확인 링크를 눌러야 실제로 알림 대상이 됩니다(비밀번호 재설정과 동일하게
  // 원본 토큰은 저장하지 않고 해시만 대조합니다).
  async confirm(rawToken: string): Promise<void> {
    const subscription = await this.repository.findOne({
      where: { verificationTokenHash: this.hashToken(rawToken) },
    });
    if (!subscription) {
      throw new NotFoundException('유효하지 않거나 만료된 링크입니다.');
    }
    subscription.verifiedAt = new Date();
    subscription.verificationTokenHash = null;
    await this.repository.save(subscription);
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async sendVerification(
    subscription: RestockSubscription,
    rawToken: string,
  ): Promise<void> {
    const frontendUrl = this.configService.get<string>('app.frontendUrl');
    const confirmUrl = `${frontendUrl}/restock-subscriptions/confirm?token=${rawToken}`;
    const label = subscription.productOption
      ? `${subscription.product.name} (${subscription.productOption.name})`
      : subscription.product.name;
    const message = `[Gumato] "${label}" 재입고 알림 신청을 확인해주세요: ${confirmUrl}`;

    // 재입고 알림(notifySubscribers)과 달리 여기서는 실패를 삼키지 않고 그대로
    // 던집니다. 확인 메시지가 실제로 안 갔는데 신청은 "성공"으로 응답하면, 고객은
    // 영원히 확인할 방법이 없는 채로 남습니다(막다른 상태).
    if (subscription.email) {
      await this.emailService.send(subscription.email, '[Gumato] 재입고 알림 신청 확인', message);
    }
    if (subscription.phone) {
      await this.notificationService.send(subscription.phone, message);
    }
  }

  // 찜한 상품이 품절되면(재고가 0이 되면), 그 상품을 찜한 회원들을 재입고 알림에 자동으로
  // 등록합니다. 찜하기 자체가 "이 상품에 관심 있다"는 신호인데, 지금까지는 품절돼도
  // 회원이 재입고 알림을 또 직접 신청해야만 했습니다. 위시리스트는 상품 단위(옵션 구분
  // 없음)라 옵션 상관없이 상품 전체 재입고 알림으로 등록합니다.
  async autoSubscribeWishlistedUsers(productId: string): Promise<void> {
    const wishlistItems = await this.wishlistItemRepository.find({
      where: { product: { id: productId } },
    });
    if (wishlistItems.length === 0) {
      return;
    }

    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product) {
      return;
    }

    const existing = await this.repository.find({
      where: { product: { id: productId }, productOption: IsNull(), notified: false },
    });
    const alreadySubscribedEmails = new Set(
      existing
        .map((subscription) => subscription.email)
        .filter((email): email is string => !!email),
    );

    const newSubscriptions = wishlistItems
      .filter((item) => !alreadySubscribedEmails.has(item.user.email))
      .map((item) =>
        this.repository.create({
          product,
          productOption: null,
          email: item.user.email,
          phone: null,
          notified: false,
          // 회원 가입 시 등록한(로그인·비밀번호 재설정에도 쓰이는) 본인 계정 이메일이라,
          // 낯선 사람이 입력한 연락처와 달리 이미 본인 소유로 취급해 바로 확인 처리합니다.
          verifiedAt: new Date(),
        }),
      );
    if (newSubscriptions.length === 0) {
      return;
    }
    await this.repository.save(newSubscriptions);
  }

  async findAllForAdmin(
    query: AdminRestockSubscriptionQueryDto,
  ): Promise<{ items: RestockSubscription[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('subscription')
      .innerJoin('subscription.product', 'product')
      .orderBy('subscription.createdAt', 'DESC');

    if (query.search) {
      qb.andWhere('product.name LIKE :search', { search: `%${query.search}%` });
    }
    if (query.status === AdminRestockSubscriptionStatus.UNVERIFIED) {
      qb.andWhere('subscription.verifiedAt IS NULL');
    } else if (query.status === AdminRestockSubscriptionStatus.PENDING) {
      qb.andWhere('subscription.verifiedAt IS NOT NULL').andWhere('subscription.notified = false');
    } else if (query.status === AdminRestockSubscriptionStatus.NOTIFIED) {
      qb.andWhere('subscription.notified = true');
    }

    const total = await qb.getCount();
    if (total === 0) {
      return { items: [], total: 0 };
    }

    // join이 있으면 skip()/take()가 조용히 무시되므로 offset()/limit()을 씁니다
    // (관리자 주문 목록 페이지네이션과 동일한 이유).
    const idRows = await qb
      .select('subscription.id', 'id')
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getRawMany<{ id: string }>();

    // product/productOption이 eager 관계라도 QueryBuilder로 가져온 엔티티에는 자동으로
    // 채워지지 않으므로(eager는 find()류에만 적용됨), id만 뽑아 find()로 다시 조회합니다.
    const rows = await this.repository.find({ where: { id: In(idRows.map((row) => row.id)) } });
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const items = idRows
      .map((row) => rowsById.get(row.id))
      .filter((row): row is RestockSubscription => !!row);

    return { items, total };
  }

  // 관리자가 재고를 0에서 1 이상으로 바꿨을 때 ProductService가 호출합니다.
  async notifySubscribers(productId: string, productOptionId: string | null): Promise<void> {
    const subscriptions = await this.repository.find({
      where: {
        product: { id: productId },
        productOption: productOptionId ? { id: productOptionId } : IsNull(),
        notified: false,
        // 연락처 소유를 확인한(verifiedAt이 있는) 신청에만 실제로 발송합니다.
        verifiedAt: Not(IsNull()),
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
