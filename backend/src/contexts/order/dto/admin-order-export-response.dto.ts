import { Order } from '../domain/order.entity';
import { OrderResponseDto, toOrderResponseDto } from './order-response.dto';

// 엑셀 내보내기 화면은 결제 정보(입금자명/결제확인일시)도 한 줄에 함께 필요합니다.
// 별도로 /api/admin/payments를 다시 조회하지 않도록 조회 시점에 함께 묶어서 내려줍니다.
export interface AdminOrderExportResponseDto extends OrderResponseDto {
  depositorName: string | null;
  paymentConfirmedAt: Date | null;
}

export const toAdminOrderExportResponseDto = (
  order: Order,
  depositorName: string | null,
  paymentConfirmedAt: Date | null,
): AdminOrderExportResponseDto => ({
  ...toOrderResponseDto(order),
  depositorName,
  paymentConfirmedAt,
});
