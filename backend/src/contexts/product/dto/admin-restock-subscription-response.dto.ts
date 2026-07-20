import { RestockSubscription } from '../domain/restock-subscription.entity';
import { AdminRestockSubscriptionStatus } from './admin-restock-subscription-status.enum';

export interface AdminRestockSubscriptionResponseDto {
  id: string;
  productName: string;
  optionName: string | null;
  contact: string;
  status: AdminRestockSubscriptionStatus;
  notified: boolean;
  createdAt: Date;
}

export interface PaginatedAdminRestockSubscriptionsResponseDto {
  items: AdminRestockSubscriptionResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const toStatus = (subscription: RestockSubscription): AdminRestockSubscriptionStatus => {
  if (!subscription.verifiedAt) {
    return AdminRestockSubscriptionStatus.UNVERIFIED;
  }
  return subscription.notified
    ? AdminRestockSubscriptionStatus.NOTIFIED
    : AdminRestockSubscriptionStatus.PENDING;
};

export const toAdminRestockSubscriptionResponseDto = (
  subscription: RestockSubscription,
): AdminRestockSubscriptionResponseDto => ({
  id: subscription.id,
  productName: subscription.product.name,
  optionName: subscription.productOption?.name ?? null,
  contact: (subscription.email ?? subscription.phone) as string,
  status: toStatus(subscription),
  notified: subscription.notified,
  createdAt: subscription.createdAt,
});
